import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WorkPilotApi } from '@/lib/api-client';
import type { Message } from '@/lib/types';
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
    const createMessage = vi.fn<WorkPilotApi['createMessage']>();
    const api = createApi({ createMessage });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(result.current.sendMessage('   ')).resolves.toBe(false);
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('blocks duplicate pending sends and appends both returned messages', async () => {
    const pending = deferred<{ userMessage: Message; assistantMessage: Message }>();
    const createMessage = vi.fn<WorkPilotApi['createMessage']>().mockReturnValue(pending.promise);
    const api = createApi({ createMessage });
    const { result } = renderHook(() => useMessages('conversation-1', api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let firstSend!: Promise<boolean>;
    act(() => {
      firstSend = result.current.sendMessage('  请总结项目  ');
    });
    await waitFor(() => expect(result.current.isSending).toBe(true));
    await expect(result.current.sendMessage('重复提交')).resolves.toBe(false);
    expect(createMessage).toHaveBeenCalledTimes(1);
    expect(createMessage).toHaveBeenCalledWith('conversation-1', { content: '请总结项目' });

    await act(async () => {
      pending.resolve({ userMessage, assistantMessage });
      await firstSend;
    });
    expect(result.current.messages).toEqual([userMessage, assistantMessage]);
    expect(result.current.isSending).toBe(false);
  });

  it('returns false and exposes an error so the composer can preserve its draft', async () => {
    const api = createApi({
      createMessage: vi.fn().mockRejectedValue(new Error('发送失败')),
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
});
