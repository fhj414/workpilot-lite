'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type WorkPilotApi } from '@/lib/api-client';
import type { AgentStreamEvent, Message } from '@/lib/types';

export interface AgentActivity {
  kind: 'status' | 'tool';
  message: string;
  toolName?: string;
}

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
  const [sendingConversationId, setSendingConversationId] = useState<string | null>(null);
  const [activityState, setActivityState] = useState<{
    conversationId: string;
    activity: AgentActivity;
  } | null>(null);
  const sendingRef = useRef(false);
  const selectedIdRef = useRef(conversationId);
  const abortControllerRef = useRef<AbortController | null>(null);

  const isCurrentLoad = loaded.conversationId === conversationId;
  const messages = isCurrentLoad ? loaded.messages : [];
  const isLoading = Boolean(conversationId) && !isCurrentLoad;
  const error = isCurrentLoad
    ? sendError?.conversationId === conversationId
      ? sendError.message
      : loaded.error
    : null;
  const isSending = sendingConversationId === conversationId;
  const agentActivity =
    activityState?.conversationId === conversationId ? activityState.activity : null;

  useEffect(() => {
    const previousConversationId = selectedIdRef.current;
    selectedIdRef.current = conversationId;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    sendingRef.current = false;
    setSendingConversationId((current) => (current === previousConversationId ? null : current));
    setActivityState((current) =>
      current?.conversationId === previousConversationId ? null : current,
    );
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
      if (
        !conversationId ||
        loaded.conversationId !== conversationId ||
        !normalizedContent ||
        sendingRef.current
      ) {
        return false;
      }

      sendingRef.current = true;
      setSendingConversationId(conversationId);
      setSendError(null);
      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      const optimisticKey = `${conversationId}-${Date.now()}`;
      const optimisticUserId = `optimistic-user-${optimisticKey}`;
      const optimisticAssistantId = `optimistic-assistant-${optimisticKey}`;
      const createdAt = new Date().toISOString();
      const optimisticUser: Message = {
        id: optimisticUserId,
        conversationId,
        role: 'user',
        content: normalizedContent,
        createdAt,
      };
      const optimisticAssistant: Message = {
        id: optimisticAssistantId,
        conversationId,
        role: 'assistant',
        content: '',
        createdAt,
      };
      setLoaded((current) => ({
        conversationId,
        messages: [
          ...(current.conversationId === conversationId ? current.messages : []),
          optimisticUser,
          optimisticAssistant,
        ],
        error: null,
      }));
      setActivityState({
        conversationId,
        activity: { kind: 'status', message: '正在连接 Agent' },
      });

      const handleEvent = (event: AgentStreamEvent) => {
        if (selectedIdRef.current !== conversationId) return;
        if (event.type === 'agent_status') {
          setActivityState({
            conversationId,
            activity: { kind: 'status', message: event.message },
          });
          return;
        }
        if (
          event.type === 'tool_started' ||
          event.type === 'tool_completed' ||
          event.type === 'tool_failed'
        ) {
          setActivityState({
            conversationId,
            activity: { kind: 'tool', message: event.label, toolName: event.name },
          });
          return;
        }
        if (event.type === 'token') {
          setLoaded((current) => ({
            ...current,
            messages: current.messages.map((message) =>
              message.id === optimisticAssistantId
                ? { ...message, content: message.content + event.content }
                : message,
            ),
          }));
          return;
        }
        if (event.type === 'completed') {
          setLoaded((current) => ({
            conversationId,
            messages: [
              ...current.messages.filter(
                ({ id }) => id !== optimisticUserId && id !== optimisticAssistantId,
              ),
              event.userMessage,
              event.assistantMessage,
            ],
            error: null,
          }));
          setActivityState(null);
        }
      };

      try {
        await client.streamMessage(
          conversationId,
          { content: normalizedContent },
          handleEvent,
          abortController.signal,
        );
        return true;
      } catch (caught) {
        if (selectedIdRef.current === conversationId && !abortController.signal.aborted) {
          setLoaded((current) => ({
            ...current,
            messages: current.messages.filter(
              ({ id }) => id !== optimisticUserId && id !== optimisticAssistantId,
            ),
          }));
          setSendError({ conversationId, message: errorMessage(caught) });
        }
        setActivityState((current) =>
          current?.conversationId === conversationId ? null : current,
        );
        return false;
      } finally {
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
          sendingRef.current = false;
          setSendingConversationId(null);
        }
      }
    },
    [client, conversationId, loaded.conversationId],
  );

  return { messages, isLoading, isSending, error, agentActivity, sendMessage };
}
