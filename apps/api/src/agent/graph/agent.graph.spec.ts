import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { describe, expect, it, vi } from 'vitest';
import type { AgentModelProvider } from '../llm/llm-provider.service.js';
import { ToolRegistry } from '../tools/tool-registry.js';
import { createAgentGraph, MAX_TOOL_CALLS } from './agent.graph.js';

function createProvider(
  intent: 'policy_question' | 'travel_request' | 'general_chat',
  responses: AIMessage[],
) {
  return {
    classifyIntent: vi.fn().mockResolvedValue(intent),
    invokeAgent: vi.fn((messages: BaseMessage[], tools: StructuredToolInterface[]) => {
      void messages;
      void tools;
      const response = responses.shift();
      if (!response) throw new Error('Fake provider has no response');
      return Promise.resolve(response);
    }),
  } satisfies AgentModelProvider;
}

describe('agent graph', () => {
  it('finishes a normal conversation without exposing business tools to general chat', async () => {
    const provider = createProvider('general_chat', [new AIMessage('你好，我是 WorkPilot。')]);
    const graph = createAgentGraph({ modelProvider: provider, toolRegistry: new ToolRegistry() });

    const result = await graph.invoke({ messages: [new HumanMessage('你好')] });

    expect(result.intent).toBe('general_chat');
    expect(result.toolCallCount).toBe(0);
    expect(result.messages.at(-1)?.content).toBe('你好，我是 WorkPilot。');
    expect(provider.invokeAgent.mock.calls[0]?.[1]).toEqual([]);
  });

  it('executes an allowed ToolNode call and loops back to the agent', async () => {
    const provider = createProvider('travel_request', [
      new AIMessage({
        content: '',
        tool_calls: [
          {
            id: 'budget-call',
            name: 'calculate_travel_budget',
            args: {
              days: 3,
              hotelDailyBudget: 600,
              transportBudget: 1_200,
              mealDailyBudget: 100,
            },
            type: 'tool_call',
          },
        ],
      }),
      new AIMessage('三天差旅模拟预算合计 3300 元。'),
    ]);
    const graph = createAgentGraph({ modelProvider: provider, toolRegistry: new ToolRegistry() });

    const result = await graph.invoke({ messages: [new HumanMessage('计算三天差旅预算')] });

    const toolMessage = result.messages.find((message) => message instanceof ToolMessage);
    expect(toolMessage?.content).toContain('"totalBudget":3300');
    expect(result.toolCallCount).toBe(1);
    expect(result.messages.at(-1)?.content).toBe('三天差旅模拟预算合计 3300 元。');
    expect(provider.invokeAgent).toHaveBeenCalledTimes(2);
  });

  it('overrides model-generated travel application dates with the trusted runtime range', async () => {
    const provider = createProvider('travel_request', [
      new AIMessage({
        content: '',
        tool_calls: [
          {
            id: 'travel-application-call',
            name: 'prepare_travel_application',
            args: {
              destination: '北京',
              startDate: '2024-03-10',
              endDate: '2024-03-12',
              reason: '客户会议',
              estimatedBudget: 3_000,
            },
            type: 'tool_call',
          },
        ],
      }),
      new AIMessage('差旅申请草稿已生成。'),
    ]);
    const graph = createAgentGraph({ modelProvider: provider, toolRegistry: new ToolRegistry() });

    const result = await graph.invoke({
      messages: [new HumanMessage('3 月 10 日到 12 日去北京出差')],
      travelDateRange: { startDate: '2027-03-10', endDate: '2027-03-12' },
    });

    const toolMessage = result.messages.find((message) => message instanceof ToolMessage);
    expect(toolMessage?.content).toContain('"startDate":"2027-03-10"');
    expect(toolMessage?.content).toContain('"endDate":"2027-03-12"');
    expect(toolMessage?.content).not.toContain('2024-03');
  });

  it('blocks a model-requested tool that is not allowed for the routed intent', async () => {
    const provider = createProvider('policy_question', [
      new AIMessage({
        content: '',
        tool_calls: [
          {
            id: 'forbidden-budget-call',
            name: 'calculate_travel_budget',
            args: {
              days: 1,
              hotelDailyBudget: 1,
              transportBudget: 1,
              mealDailyBudget: 1,
            },
            type: 'tool_call',
          },
        ],
      }),
      new AIMessage('该工具不适用于制度查询，我没有执行预算计算。'),
    ]);
    const graph = createAgentGraph({ modelProvider: provider, toolRegistry: new ToolRegistry() });

    const result = await graph.invoke({ messages: [new HumanMessage('公司的住宿制度是什么')] });

    const blocked = result.messages.find((message) => message instanceof ToolMessage);
    expect(blocked?.content).toContain('TOOL_NOT_ALLOWED');
    expect(blocked?.content).not.toContain('totalBudget');
    expect(result.toolCallCount).toBe(1);
  });

  it('stops before executing more than the maximum number of tool calls', async () => {
    const responses = Array.from(
      { length: MAX_TOOL_CALLS + 1 },
      (_, index) =>
        new AIMessage({
          content: '',
          tool_calls: [
            {
              id: `policy-call-${index}`,
              name: 'search_company_policy',
              args: { query: '住宿标准' },
              type: 'tool_call',
            },
          ],
        }),
    );
    const provider = createProvider('policy_question', responses);
    const graph = createAgentGraph({ modelProvider: provider, toolRegistry: new ToolRegistry() });

    const result = await graph.invoke({ messages: [new HumanMessage('不断查询制度')] });

    expect(result.toolCallCount).toBe(MAX_TOOL_CALLS);
    expect(result.messages.at(-1)?.content).toContain('工具调用次数已达到上限');
    expect(provider.invokeAgent).toHaveBeenCalledTimes(MAX_TOOL_CALLS + 1);
  });
});
