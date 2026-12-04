import type {
  AgentStreamEvent,
  CompletedAgentStreamEvent,
  Conversation,
  CreateMessageResult,
  ErrorResponse,
  Message,
} from './types';
import { parseSseStream } from './sse-parser';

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
  streamMessage(
    conversationId: string,
    input: { content: string },
    onEvent: (event: AgentStreamEvent) => void | Promise<void>,
    signal?: AbortSignal,
  ): Promise<CompletedAgentStreamEvent>;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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
    streamMessage: async (conversationId, input, onEvent, signal) => {
      try {
        const response = await fetch(
          `${normalizedBaseUrl}/conversations/${encodeURIComponent(conversationId)}/messages/stream`,
          {
            method: 'POST',
            headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
            ...(signal ? { signal } : {}),
          },
        );

        if (!response.ok) {
          const body = await parseResponseBody(response);
          if (isErrorResponse(body)) {
            throw new ApiError(body.message, response.status, body.code);
          }
          throw new ApiError('请求失败，请稍后重试。', response.status, 'HTTP_ERROR');
        }
        if (!response.body) {
          throw new ApiError('服务未返回可读取的流。', response.status, 'EMPTY_STREAM');
        }

        let completed: CompletedAgentStreamEvent | undefined;
        await parseSseStream(response.body, async ({ event, data }) => {
          if (!isRecord(data)) {
            throw new ApiError('收到无效的 Agent 事件。', response.status, 'INVALID_STREAM');
          }
          if (event === 'error') {
            const code = typeof data.code === 'string' ? data.code : 'AGENT_RUNTIME_ERROR';
            const message =
              typeof data.message === 'string' ? data.message : 'Agent 运行失败，请稍后重试。';
            throw new ApiError(message, response.status, code);
          }

          const streamEvent = { type: event, ...data } as AgentStreamEvent;
          await onEvent(streamEvent);
          if (streamEvent.type === 'completed') completed = streamEvent;
        });

        if (!completed) {
          throw new ApiError('Agent 流在完成前中断。', response.status, 'INCOMPLETE_STREAM');
        }
        return completed;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (signal?.aborted) throw error;
        throw new ApiError('无法连接到服务，请确认 API 已启动后重试。', 0, 'NETWORK_ERROR');
      }
    },
  };
}

export const apiClient = createApiClient(process.env.NEXT_PUBLIC_API_BASE_URL ?? defaultApiBaseUrl);
