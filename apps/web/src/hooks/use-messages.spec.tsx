import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WorkPilotApi } from '@/lib/api-client';
import type { CompletedAgentStreamEvent, Message } from '@/lib/types';
import { useMessages } from './use-messages';

const userMessage: Message = {
  id: 'message-1',
  conversationId: 'conversation-1',
  role: 'user',
  content: '请总结项目',
  createdAt: '2026-12-03T10:00:00.000Z',
};
const assistantMessage: Message = {
  ...userMessage,
  id: 'message-2',
  role: 'assistant',
  content: '这是模拟回复。',
};

function createApi(overrides: Partial<WorkPilotApi> = {}): WorkPilotApi {
  return {
    listConversations: vi.fn().mockResolvedValue([]),
    createConversation: vi.fn(),
    listMessages: vi.fn().mockResolvedValue([]),
    createMessage: vi.fn().mockResolvedValue({ userMessage, assistantMessage }),
    streamMessage: vi.fn(async (_conversationId, _input, onEvent) => {
      const completed: CompletedAgentStreamEvent = {
        type: 'completed',
        userMessage,
        assistantMessage,
        intent: 'general_chat',
        toolCallCount: 0,
      };
      await onEvent(completed);
      return completed;
    }),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('useMessages', () => {
  it('loads history and clears stale rows when selection changes', async () => {
    const listMessages = vi
      .fn<WorkPilotApi['listMessages']>()
      .mockResolvedValueOnce([userMessage])
      .mockResolvedValueOnce([]);
    const api = createApi({ listMessages });
    const { result, rerender } = renderHook(
      ({ conversationId }) => useMessages(conversationId, api),
      { initialProps: { conversationId: 'conversation-1' as string | null } },
    );

    await waitFor(() => expect(result.current.messages).toEqual([userMessage]));
    rerender({ conversationId: 'conversation-2' });
    await waitFor(() => expect(result.current.messages).toEqual([]));
    expect(listMessages).toHaveBeenLastCalledWith('conversation-2');
  });

  it('rejects empty content locally', async () => {
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>();
    const api = createApi({ streamMessage });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(result.current.sendMessage('   ')).resolves.toBe(false);
    expect(streamMessage).not.toHaveBeenCalled();
  });

  it('blocks duplicate pending sends and appends both returned messages', async () => {
    const pending = deferred<CompletedAgentStreamEvent>();
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>(
      async (_conversationId, _input, onEvent) => {
        const completed = await pending.promise;
        await onEvent(completed);
        return completed;
      },
    );
    const api = createApi({ streamMessage });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let firstSend!: Promise<boolean>;
    act(() => {
      firstSend = result.current.sendMessage('  请总结项目  ');
    });
    await waitFor(() => expect(result.current.isSending).toBe(true));
    await expect(result.current.sendMessage('重复提交')).resolves.toBe(false);
    expect(streamMessage).toHaveBeenCalledTimes(1);
    expect(streamMessage).toHaveBeenCalledWith(
      'conversation-1',
      { content: '请总结项目' },
      expect.any(Function),
      expect.any(AbortSignal),
    );

    await act(async () => {
      pending.resolve({
        type: 'completed',
        userMessage,
        assistantMessage,
        intent: 'general_chat',
        toolCallCount: 0,
      });
      await firstSend;
    });
    expect(result.current.messages).toEqual([userMessage, assistantMessage]);
    expect(result.current.isSending).toBe(false);
  });

  it('returns false and exposes an error so the composer can preserve its draft', async () => {
    const api = createApi({
      streamMessage: vi.fn().mockRejectedValue(new Error('发送失败')),
    });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let sent = true;
    await act(async () => {
      sent = await result.current.sendMessage('保留这段内容');
    });

    expect(sent).toBe(false);
    expect(result.current.error).toBe('发送失败');
  });

  it('updates the temporary assistant message and activity from backend stream events', async () => {
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>(
      async (_conversationId, _input, onEvent) => {
        await onEvent({ type: 'agent_status', node: 'intent_router', message: '正在分析问题' });
        await onEvent({
          type: 'tool_started',
          name: 'search_company_policy',
          label: '正在查询企业制度',
        });
        await onEvent({ type: 'token', content: '模拟' });
        await onEvent({ type: 'token', content: '制度回答' });
        const completed: CompletedAgentStreamEvent = {
          type: 'completed',
          userMessage,
          assistantMessage: { ...assistantMessage, content: '模拟制度回答' },
          intent: 'policy_question',
          toolCallCount: 1,
        };
        await onEvent(completed);
        return completed;
      },
    );
    const api = createApi({ streamMessage });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.sendMessage('查询制度');
    });

    expect(result.current.messages.at(-1)?.content).toBe('模拟制度回答');
    expect(result.current.agentActivity).toBeNull();
  });

  it('ignores a stale response from the previously selected conversation', async () => {
    const oldRequest = deferred<Message[]>();
    const listMessages = vi
      .fn<WorkPilotApi['listMessages']>()
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce([]);
    const api = createApi({ listMessages });
    const { result, rerender } = renderHook(
      ({ conversationId }) => useMessages(conversationId, api),
      { initialProps: { conversationId: 'conversation-1' } },
    );

    rerender({ conversationId: 'conversation-2' });
    await waitFor(() => expect(listMessages).toHaveBeenCalledTimes(2));
    await act(async () => {
      oldRequest.resolve([userMessage]);
      await oldRequest.promise;
    });
    expect(result.current.messages).toEqual([]);
  });

  it('does not send until the selected conversation history has loaded', async () => {
    const historyRequest = deferred<Message[]>();
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>();
    const api = createApi({
      listMessages: vi.fn().mockReturnValue(historyRequest.promise),
      streamMessage,
    });
    const { result } = renderHook(() => useMessages('conversation-1', api));

    expect(result.current.isLoading).toBe(true);
    await expect(result.current.sendMessage('过早发送')).resolves.toBe(false);
    expect(streamMessage).not.toHaveBeenCalled();

    await act(async () => {
      historyRequest.resolve([]);
      await historyRequest.promise;
    });
  });

  it('clears the sending marker when conversation selection aborts a stream', async () => {
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>(
      (_conversationId, _input, _onEvent, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    const api = createApi({ streamMessage });
    const { result, rerender } = renderHook(
      ({ conversationId }) => useMessages(conversationId, api),
      { initialProps: { conversationId: 'conversation-1' as string | null } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      void result.current.sendMessage('正在发送');
    });
    await waitFor(() => expect(result.current.isSending).toBe(true));
    rerender({ conversationId: 'conversation-2' });
    await waitFor(() => expect(result.current.isSending).toBe(false));
    rerender({ conversationId: 'conversation-1' });
    await waitFor(() => expect(result.current.isSending).toBe(false));
  });
});
