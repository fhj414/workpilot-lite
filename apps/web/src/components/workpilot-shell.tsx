'use client';

import { useMemo, useState } from 'react';
import { useConversations } from '@/hooks/use-conversations';
import { useMessages } from '@/hooks/use-messages';
import { apiClient, type WorkPilotApi } from '@/lib/api-client';
import { ChatPanel } from './chat-panel';
import { Sidebar } from './sidebar';

export function WorkPilotShell({ client = apiClient }: { client?: WorkPilotApi }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const conversationState = useConversations(client);
  const messageState = useMessages(selectedId, client);
  const selectedConversation = useMemo(
    () => conversationState.conversations.find(({ id }) => id === selectedId) ?? null,
    [conversationState.conversations, selectedId],
  );

  async function createConversation() {
    const created = await conversationState.createConversation();
    if (created) setSelectedId(created.id);
  }

  async function sendMessage(content: string): Promise<boolean> {
    const sent = await messageState.sendMessage(content);
    if (sent) void conversationState.refresh();
    return sent;
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-hidden bg-slate-950 md:h-dvh md:flex-row">
      <Sidebar
        conversations={conversationState.conversations}
        selectedId={selectedId}
        isLoading={conversationState.isLoading}
        isCreating={conversationState.isCreating}
        error={conversationState.error}
        onSelect={setSelectedId}
        onCreate={() => void createConversation()}
      />
      <ChatPanel
        conversation={selectedConversation}
        messages={messageState.messages}
        isLoading={messageState.isLoading}
        isSending={messageState.isSending}
        error={messageState.error}
        agentActivity={messageState.agentActivity}
        onSend={sendMessage}
      />
    </div>
  );
}
