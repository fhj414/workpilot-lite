import type { AgentIntent } from './graph/agent.state.js';

export interface StoredChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export type AgentRuntimeEvent =
  | { type: 'run_started'; runId: string }
  | { type: 'agent_status'; node: string; message: string }
  | { type: 'tool_started'; name: string; label: string }
  | { type: 'tool_completed'; name: string; label: string }
  | { type: 'tool_failed'; name: string; label: string }
  | { type: 'token'; content: string };

export interface AgentRuntimeInput {
  history: StoredChatMessage[];
  content: string;
  signal?: AbortSignal;
  onEvent?: (event: AgentRuntimeEvent) => void | Promise<void>;
}

export interface AgentRuntimeResult {
  content: string;
  intent: AgentIntent;
  toolCallCount: number;
}
