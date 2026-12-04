import type { Conversation, CreateMessageResult, ErrorResponse, Message } from './types';

const defaultApiBaseUrl = 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface WorkPilotApi {
  listConversations(): Promise<Conversation[]>;
  createConversation(input?: { title?: string }): Promise<Conversation>;
  listMessages(conversationId: string): Promise<Message[]>;
  createMessage(conversationId: string, input: { content: string }): Promise<CreateMessageResult>;
}

function isErrorResponse(value: unknown): value is ErrorResponse {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.statusCode === 'number' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function createApiClient(baseUrl: string): WorkPilotApi {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${normalizedBaseUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          ...init?.headers,
        },
      });
      const body = await parseResponseBody(response);

      if (!response.ok) {
        if (isErrorResponse(body)) {
          throw new ApiError(body.message, response.status, body.code);
        }
        throw new ApiError('请求失败，请稍后重试。', response.status, 'HTTP_ERROR');
      }

      return body as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('无法连接到服务，请确认 API 已启动后重试。', 0, 'NETWORK_ERROR');
    }
  }

  return {
    listConversations: () => request<Conversation[]>('/conversations'),
    createConversation: (input = {}) =>
      request<Conversation>('/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    listMessages: (conversationId) =>
      request<Message[]>(`/conversations/${encodeURIComponent(conversationId)}/messages`),
    createMessage: (conversationId, input) =>
      request<CreateMessageResult>(
        `/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        },
      ),
  };
}

export const apiClient = createApiClient(process.env.NEXT_PUBLIC_API_BASE_URL ?? defaultApiBaseUrl);
