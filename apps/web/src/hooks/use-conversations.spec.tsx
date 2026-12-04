import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { WorkPilotApi } from '@/lib/api-client';
import type { Conversation } from '@/lib/types';
import { useConversations } from './use-conversations';

const firstConversation: Conversation = {
  id: 'conversation-1',
  tenantId: 'demo-tenant',
  userId: 'demo-user',
  title: '已有会话',
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
};

function createApi(overrides: Partial<WorkPilotApi> = {}): WorkPilotApi {
  return {
    listConversations: vi.fn().mockResolvedValue([]),
    createConversation: vi.fn().mockResolvedValue(firstConversation),
    listMessages: vi.fn().mockResolvedValue([]),
    createMessage: vi.fn(),
    streamMessage: vi.fn(),
    ...overrides,
  };
}

describe('useConversations', () => {
  it('loads conversations initially and refreshes on demand', async () => {
    const listConversations = vi
      .fn<WorkPilotApi['listConversations']>()
      .mockResolvedValueOnce([firstConversation])
      .mockResolvedValueOnce([]);
    const api = createApi({ listConversations });
    const { result } = renderHook(() => useConversations(api));

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.conversations).toEqual([firstConversation]));
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.conversations).toEqual([]);
    expect(listConversations).toHaveBeenCalledTimes(2);
  });

  it('creates a conversation and inserts it first', async () => {
    const created = { ...firstConversation, id: 'conversation-2', title: '新会话' };
    const api = createApi({
      listConversations: vi.fn().mockResolvedValue([firstConversation]),
      createConversation: vi.fn().mockResolvedValue(created),
    });
    const { result } = renderHook(() => useConversations(api));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let returned: Conversation | null = null;
    await act(async () => {
      returned = await result.current.createConversation();
    });

    expect(returned).toEqual(created);
    expect(result.current.conversations).toEqual([created, firstConversation]);
    expect(result.current.isCreating).toBe(false);
  });

  it('surfaces readable API failures', async () => {
    const api = createApi({
      listConversations: vi.fn().mockRejectedValue(new Error('加载失败')),
    });
    const { result } = renderHook(() => useConversations(api));

    await waitFor(() => expect(result.current.error).toBe('加载失败'));
    expect(result.current.isLoading).toBe(false);
  });
});
