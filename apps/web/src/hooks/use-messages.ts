'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type WorkPilotApi } from '@/lib/api-client';
import type { Message } from '@/lib/types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '消息操作失败，请稍后重试。';
}

export function useMessages(conversationId: string | null, client: WorkPilotApi = apiClient) {
  const [loaded, setLoaded] = useState<{
    conversationId: string | null;
    messages: Message[];
    error: string | null;
  }>({ conversationId: null, messages: [], error: null });
  const [sendError, setSendError] = useState<{ conversationId: string; message: string } | null>(
    null,
  );
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const selectedIdRef = useRef(conversationId);

  const isCurrentLoad = loaded.conversationId === conversationId;
  const messages = isCurrentLoad ? loaded.messages : [];
  const isLoading = Boolean(conversationId) && !isCurrentLoad;
  const error = isCurrentLoad
    ? sendError?.conversationId === conversationId
      ? sendError.message
      : loaded.error
    : null;

  useEffect(() => {
    selectedIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    let active = true;

    if (!conversationId) {
      return () => {
        active = false;
      };
    }

    void client
      .listMessages(conversationId)
      .then((loaded) => {
        if (active) setLoaded({ conversationId, messages: loaded, error: null });
      })
      .catch((caught: unknown) => {
        if (active) {
          setLoaded({ conversationId, messages: [], error: errorMessage(caught) });
        }
      });

    return () => {
      active = false;
    };
  }, [client, conversationId]);

  const sendMessage = useCallback(
    async (content: string): Promise<boolean> => {
      const normalizedContent = content.trim();
      if (!conversationId || !normalizedContent || sendingRef.current) return false;

      sendingRef.current = true;
      setIsSending(true);
      setSendError(null);
      try {
        const result = await client.createMessage(conversationId, { content: normalizedContent });
        if (selectedIdRef.current === conversationId) {
          setLoaded((current) => ({
            conversationId,
            messages: [
              ...(current.conversationId === conversationId ? current.messages : []),
              result.userMessage,
              result.assistantMessage,
            ],
            error: null,
          }));
        }
        return true;
      } catch (caught) {
        if (selectedIdRef.current === conversationId) {
          setSendError({ conversationId, message: errorMessage(caught) });
        }
        return false;
      } finally {
        sendingRef.current = false;
        setIsSending(false);
      }
    },
    [client, conversationId],
  );

  return { messages, isLoading, isSending, error, sendMessage };
}
