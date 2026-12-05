import { Body, Controller, Get, HttpException, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AgentRuntimeEvent } from '../agent/agent-runtime.types.js';
import { LLMConfigurationError } from '../agent/llm/llm-provider.service.js';
import {
  conversationIdSchema,
  createConversationSchema,
  createMessageSchema,
  type CreateConversationInput,
  type CreateMessageInput,
} from './conversation.schemas.js';
import { ConversationsService } from './conversations.service.js';
import { serializeSseEvent } from './sse-event.js';

function publicStreamError(error: unknown): { code: string; message: string } {
  if (error instanceof LLMConfigurationError) {
    return {
      code: 'CONFIGURATION_ERROR',
      message: '模型服务尚未配置，请联系管理员设置 LLM_API_KEY 和 LLM_MODEL。',
    };
  }
  if (error instanceof HttpException) {
    return {
      code: error.getStatus() === 404 ? 'NOT_FOUND' : 'REQUEST_ERROR',
      message: error.message,
    };
  }
  return { code: 'AGENT_RUNTIME_ERROR', message: 'Agent 运行失败，请稍后重试。' };
}

function runtimeEventData(event: AgentRuntimeEvent): Record<string, unknown> {
  const data = { ...event } as Record<string, unknown>;
  delete data.type;
  return data;
}

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  list() {
    return this.conversationsService.list();
  }

  @Post()
  create(@Body({ schema: createConversationSchema }) input: CreateConversationInput) {
    return this.conversationsService.create(input);
  }

  @Get(':id/messages')
  listMessages(@Param('id', { schema: conversationIdSchema }) id: string) {
    return this.conversationsService.listMessages(id);
  }

  @Post(':id/messages')
  createMessage(
    @Param('id', { schema: conversationIdSchema }) id: string,
    @Body({ schema: createMessageSchema }) input: CreateMessageInput,
  ) {
    return this.conversationsService.createMessage(id, input);
  }

  @Post(':id/messages/stream')
  async streamMessage(
    @Param('id', { schema: conversationIdSchema }) id: string,
    @Body({ schema: createMessageSchema }) input: CreateMessageInput,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    // Preserve the JSON 404 contract before committing SSE response headers.
    await this.conversationsService.assertOwnedConversation(id);

    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders();

    const abortController = new AbortController();
    const handleClose = () => abortController.abort();
    response.once('close', handleClose);

    const writeEvent = (event: string, data: unknown) => {
      if (abortController.signal.aborted || response.writableEnded || response.destroyed) return;
      response.write(serializeSseEvent(event, data));
    };

    try {
      const result = await this.conversationsService.streamMessage(id, input, {
        signal: abortController.signal,
        onEvent: (event) => writeEvent(event.type, runtimeEventData(event)),
      });
      writeEvent('completed', {
        userMessage: result.userMessage,
        assistantMessage: result.assistantMessage,
        intent: result.runtime.intent,
        toolCallCount: result.runtime.toolCallCount,
      });
    } catch (error) {
      if (!abortController.signal.aborted) {
        writeEvent('error', publicStreamError(error));
      }
    } finally {
      response.off('close', handleClose);
      if (!response.writableEnded && !response.destroyed) response.end();
    }
  }
}
