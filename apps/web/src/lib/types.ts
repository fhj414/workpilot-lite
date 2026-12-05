export type MessageRole = 'user' | 'assistant' | 'system';

export interface Conversation {
  id: string;
  tenantId: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: string;
}

export interface CreateMessageResult {
  userMessage: Message;
  assistantMessage: Message;
}

export type AgentIntent = 'policy_question' | 'travel_request' | 'general_chat';

export type AgentStreamEvent =
  | { type: 'run_started'; runId: string }
  | { type: 'agent_status'; node: string; message: string }
  | { type: 'tool_started'; name: string; label: string }
  | { type: 'tool_completed'; name: string; label: string }
  | { type: 'tool_failed'; name: string; label: string }
  | { type: 'token'; content: string }
  | {
      type: 'completed';
      userMessage: Message;
      assistantMessage: Message;
      intent: AgentIntent;
      toolCallCount: number;
    };

export type CompletedAgentStreamEvent = Extract<AgentStreamEvent, { type: 'completed' }>;

export interface ErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  path: string;
  timestamp: string;
}
