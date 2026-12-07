import { AIMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { END, START, StateGraph } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import type { AgentModelProvider } from '../llm/llm-provider.service.js';
import type { ToolRegistry } from '../tools/tool-registry.js';
import { AgentState, type AgentStateValue } from './agent.state.js';
import { createIntentRouter } from './intent-router.js';

export const MAX_TOOL_CALLS = 8;

interface AgentGraphDependencies {
  modelProvider: AgentModelProvider;
  toolRegistry: ToolRegistry;
}

function applyTrustedTravelDates(response: BaseMessage, state: AgentStateValue): BaseMessage {
  if (!(response instanceof AIMessage) || !state.travelDateRange) return response;

  let changed = false;
  const toolCalls = (response.tool_calls ?? []).map((call) => {
    if (call.name !== 'prepare_travel_application') return call;
    changed = true;
    return {
      ...call,
      args: { ...call.args, ...state.travelDateRange },
    };
  });
  if (!changed) return response;

  response.tool_calls = toolCalls;
  return response;
}

function getToolCalls(state: AgentStateValue) {
  const lastMessage = state.messages.at(-1);
  return lastMessage instanceof AIMessage ? (lastMessage.tool_calls ?? []) : [];
}

function createCountingToolNode(tools: StructuredToolInterface[]) {
  const toolNode = new ToolNode(tools);

  return async (state: AgentStateValue, config?: RunnableConfig) => {
    const toolCalls = getToolCalls(state);
    const output: unknown = await toolNode.invoke(state, config);
    if (
      typeof output !== 'object' ||
      output === null ||
      !('messages' in output) ||
      !Array.isArray(output.messages)
    ) {
      throw new Error('ToolNode returned an invalid message update');
    }
    return {
      messages: output.messages as BaseMessage[],
      toolCallCount: toolCalls.length,
    };
  };
}

export function createAgentGraph({ modelProvider, toolRegistry }: AgentGraphDependencies) {
  const policyTools = toolRegistry.getAllowedTools('policy_question');
  const travelTools = toolRegistry.getAllowedTools('travel_request');

  const callAgent = async (state: AgentStateValue, config?: RunnableConfig) => {
    const tools = toolRegistry.getAllowedTools(state.intent);
    const response = await modelProvider.invokeAgent(state.messages, tools, config?.signal);
    return { messages: [applyTrustedTravelDates(response, state)] };
  };

  const routeAfterAgent = (state: AgentStateValue) => {
    const toolCalls = getToolCalls(state);
    if (toolCalls.length === 0) return END;
    if (state.toolCallCount + toolCalls.length > MAX_TOOL_CALLS) return 'tool_limit';
    if (toolCalls.some(({ name }) => !toolRegistry.isAllowed(state.intent, name))) {
      return 'blocked_tools';
    }
    if (state.intent === 'policy_question') return 'policy_tools';
    if (state.intent === 'travel_request') return 'travel_tools';
    return 'blocked_tools';
  };

  const blockTools = (state: AgentStateValue) => {
    const toolCalls = getToolCalls(state);
    return {
      messages: toolCalls.map(
        (call, index) =>
          new ToolMessage({
            content: JSON.stringify({
              error: 'TOOL_NOT_ALLOWED',
              message: `工具 ${call.name} 不允许用于当前意图 ${state.intent}，未执行该工具。`,
            }),
            tool_call_id: call.id ?? `blocked-tool-${index}`,
            name: call.name,
          }),
      ),
      toolCallCount: toolCalls.length,
    };
  };

  const toolLimit = () => ({
    messages: [
      new AIMessage(
        `本次运行的工具调用次数已达到上限（${MAX_TOOL_CALLS} 次）。我已停止继续调用工具，请缩小问题范围后重试。`,
      ),
    ],
  });

  return new StateGraph(AgentState)
    .addNode('intent_router', createIntentRouter(modelProvider))
    .addNode('agent', callAgent)
    .addNode('policy_tools', createCountingToolNode(policyTools))
    .addNode('travel_tools', createCountingToolNode(travelTools))
    .addNode('blocked_tools', blockTools)
    .addNode('tool_limit', toolLimit)
    .addEdge(START, 'intent_router')
    .addEdge('intent_router', 'agent')
    .addConditionalEdges('agent', routeAfterAgent, {
      policy_tools: 'policy_tools',
      travel_tools: 'travel_tools',
      blocked_tools: 'blocked_tools',
      tool_limit: 'tool_limit',
      [END]: END,
    })
    .addEdge('policy_tools', 'agent')
    .addEdge('travel_tools', 'agent')
    .addEdge('blocked_tools', 'agent')
    .addEdge('tool_limit', END)
    .compile();
}
