import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationsService } from './conversations.service.js';
import { ConversationsController } from './conversations.controller.js';

class TestSseResponse extends EventEmitter {
  readonly chunks: string[] = [];
  writableEnded = false;
  destroyed = false;

  status() {
    return this;
  }

  setHeader() {
    return this;
  }

  flushHeaders() {}

  write(chunk: string) {
    this.chunks.push(chunk);
    return true;
  }

  end() {
    this.writableEnded = true;
    return this;
  }
}

describe('ConversationsController stream errors', () => {
  it('returns a safe actionable SSE error when the configured model is unavailable in the region', async () => {
    const logger = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const providerError = Object.assign(
      new Error('403 This model is not available in your region. provider-secret-detail'),
      { status: 403 },
    );
    const conversationsService = {
      assertOwnedConversation: vi.fn().mockResolvedValue({ id: 'conversation-id' }),
      streamMessage: vi.fn().mockRejectedValue(providerError),
    } as unknown as ConversationsService;
    const controller = new ConversationsController(conversationsService);
    const response = new TestSseResponse();

    await controller.streamMessage(
      'conversation-id',
      { content: '帮我起草差旅申请' },
      {} as Request,
      response as unknown as Response,
    );

    const stream = response.chunks.join('');
    expect(stream).toContain('event: error');
    expect(stream).toContain('"code":"MODEL_UNAVAILABLE"');
    expect(stream).toContain('请联系管理员更换 LLM_MODEL');
    expect(stream).not.toContain('provider-secret-detail');
    logger.mockRestore();
  });
});
