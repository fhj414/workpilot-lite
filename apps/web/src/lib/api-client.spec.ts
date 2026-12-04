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
});
