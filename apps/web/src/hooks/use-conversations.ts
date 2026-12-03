'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient, type WorkPilotApi } from '@/lib/api-client';
import type { Conversation } from '@/lib/types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '加载会话失败，请稍后重试。';
}

export function useConversations(client: WorkPilotApi = apiClient) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setConversations(await client.listConversations());
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsLoading(false);
    }
  }, [client]);

  useEffect(() => {
    let active = true;
    void client
      .listConversations()
      .then((loaded) => {
        if (active) setConversations(loaded);
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client]);

  const createConversation = useCallback(async (): Promise<Conversation | null> => {
    if (isCreating) return null;
    setIsCreating(true);
    setError(null);
    try {
      const created = await client.createConversation();
      setConversations((current) => [created, ...current.filter(({ id }) => id !== created.id)]);
      return created;
    } catch (caught) {
      setError(errorMessage(caught));
      return null;
    } finally {
      setIsCreating(false);
    }
  }, [client, isCreating]);

  return { conversations, isLoading, isCreating, error, refresh, createConversation };
}
