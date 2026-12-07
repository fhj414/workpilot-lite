import {
  Body,
  Controller,
  Get,
  HttpException,
  Logger,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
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

  const providerStatus =
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
      ? error.status
      : undefined;
  if (providerStatus === 401) {
    return {
      code: 'MODEL_AUTHENTICATION_ERROR',
      message: '模型服务认证失败，请联系管理员检查 LLM_API_KEY。',
    };
  }
  if (providerStatus === 403 || providerStatus === 404) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: '当前模型不可用，请联系管理员更换 LLM_MODEL 或检查模型访问权限。',
    };
  }
  if (providerStatus === 429) {
    return {
      code: 'MODEL_RATE_LIMITED',
      message: '模型服务当前请求过多，请稍后重试。',
    };
  }
  if (providerStatus !== undefined && providerStatus >= 500) {
    return {
      code: 'MODEL_SERVICE_UNAVAILABLE',
      message: '模型服务暂时不可用，请稍后重试。',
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
  private readonly logger = new Logger(ConversationsController.name);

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
        this.logger.error(
          'Agent stream failed',
          error instanceof Error ? error.stack : undefined,
        );
        writeEvent('error', publicStreamError(error));
      }
    } finally {
      response.off('close', handleClose);
      if (!response.writableEnded && !response.destroyed) response.end();
    }
  }
}
