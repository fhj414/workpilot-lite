import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { z } from 'zod';

export const agentIntentSchema = z.enum(['policy_question', 'travel_request', 'general_chat']);

export type AgentIntent = z.infer<typeof agentIntentSchema>;

export const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  intent: Annotation<AgentIntent>({
    reducer: (_current, update) => update,
    default: () => 'general_chat',
  }),
  toolCallCount: Annotation<number>({
    reducer: (current, update) => current + update,
    default: () => 0,
  }),
});

export type AgentStateValue = typeof AgentState.State;
