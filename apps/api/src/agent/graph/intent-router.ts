import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { AgentModelProvider } from '../llm/llm-provider.service.js';
import { INTENT_ROUTER_SYSTEM_PROMPT } from '../prompts/system.prompt.js';
import type { AgentStateValue } from './agent.state.js';

export function createIntentRouter(modelProvider: AgentModelProvider) {
  return async (state: AgentStateValue, config?: RunnableConfig) => {
    const latestHumanMessage = [...state.messages]
      .reverse()
      .find((message) => message instanceof HumanMessage);

    if (!latestHumanMessage) {
      return { intent: 'general_chat' as const };
    }

    const content =
      typeof latestHumanMessage.content === 'string'
        ? latestHumanMessage.content
        : JSON.stringify(latestHumanMessage.content);

    try {
      const intent = await modelProvider.classifyIntent(
        [new SystemMessage(INTENT_ROUTER_SYSTEM_PROMPT), new HumanMessage(content)],
        config?.signal,
      );
      return { intent };
    } catch {
      return { intent: 'general_chat' as const };
    }
  };
}
