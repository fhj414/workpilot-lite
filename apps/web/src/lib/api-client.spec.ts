import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './api-client';

describe('api client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('composes URLs and parses JSON responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([{ id: 'conversation-1' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createApiClient('http://localhost:4000/api/v1/');

    await expect(client.listConversations()).resolves.toEqual([{ id: 'conversation-1' }]);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:4000/api/v1/conversations', {
      headers: { Accept: 'application/json' },
    });
  });

  it('sends JSON and accepts a successful empty response body', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = createApiClient('http://localhost:4000/api/v1');

    await expect(client.createConversation({ title: '季度规划' })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:4000/api/v1/conversations', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '季度规划' }),
    });
  });

  it('converts the backend error envelope into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: '消息不能为空',
            path: '/api/v1/conversations/1/messages',
            timestamp: '2026-12-03T00:00:00.000Z',
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const client = createApiClient('http://localhost:4000/api/v1');
    const result = client.createMessage('conversation-1', { content: '' });

    await expect(result).rejects.toMatchObject<ApiError>({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: '消息不能为空',
    });
  });

  it('reports a readable Chinese message for network failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')),
    );
    const client = createApiClient('http://localhost:4000/api/v1');

    await expect(client.listMessages('conversation-1')).rejects.toMatchObject<ApiError>({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
      message: '无法连接到服务，请确认 API 已启动后重试。',
    });
  });

  it('posts a message with fetch streaming and dispatches typed SSE events', async () => {
    const streamBody = new TextEncoder().encode(
      'event: agent_status\ndata: {"node":"agent","message":"正在整理回答"}\n\n' +
        'event: token\ndata: {"content":"你好"}\n\n' +
        'event: completed\ndata: {"userMessage":{"id":"u1"},"assistantMessage":{"id":"a1"},"intent":"general_chat","toolCallCount":0}\n\n',
    );
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(streamBody, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const client = createApiClient('http://localhost:4000/api/v1');
    const events: unknown[] = [];
    const abortController = new AbortController();

    const completed = await client.streamMessage(
      'conversation/with spaces',
      { content: 'hello' },
      (event) => {
        events.push(event);
      },
      abortController.signal,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4000/api/v1/conversations/conversation%2Fwith%20spaces/messages/stream',
      {
        method: 'POST',
        headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'hello' }),
        signal: abortController.signal,
      },
    );
    expect(events).toEqual([
      { type: 'agent_status', node: 'agent', message: '正在整理回答' },
      { type: 'token', content: '你好' },
      expect.objectContaining({ type: 'completed', intent: 'general_chat' }),
    ]);
    expect(completed).toMatchObject({ type: 'completed', toolCallCount: 0 });
  });

  it('turns a sanitized SSE error event into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(
            'event: error\ndata: {"code":"CONFIGURATION_ERROR","message":"模型服务尚未配置"}\n\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } },
          ),
        ),
    );
    const client = createApiClient('http://localhost:4000/api/v1');

    await expect(
      client.streamMessage('conversation-1', { content: 'hello' }, () => undefined),
    ).rejects.toMatchObject<ApiError>({
      name: 'ApiError',
      status: 200,
      code: 'CONFIGURATION_ERROR',
      message: '模型服务尚未配置',
    });
  });
});
