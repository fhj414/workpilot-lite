import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { describe, expect, it, vi } from 'vitest';
import type { AgentModelProvider } from './llm/llm-provider.service.js';
import { ToolRegistry } from './tools/tool-registry.js';
import {
  AgentRuntimeService,
  MAX_HISTORY_CHARACTERS,
  MAX_HISTORY_MESSAGES,
  buildAgentInputMessages,
} from './agent-runtime.service.js';

function createProvider(responses: AIMessage[]) {
  return {
    classifyIntent: vi.fn().mockResolvedValue('general_chat' as const),
    invokeAgent: vi.fn((messages: BaseMessage[], tools: StructuredToolInterface[]) => {
      void messages;
      void tools;
      const response = responses.shift();
      if (!response) throw new Error('Fake provider has no response');
      return Promise.resolve(response);
    }),
  } satisfies AgentModelProvider;
}

describe('buildAgentInputMessages', () => {
  it('preserves the trusted system prompt and converts stored roles in order', () => {
    const messages = buildAgentInputMessages(
      [
        { role: 'system', content: 'stored system context' },
        { role: 'user', content: 'old user message' },
        { role: 'assistant', content: 'old assistant reply' },
      ],
      'new user message',
    );

    expect(messages).toHaveLength(5);
    expect(messages[0]).toBeInstanceOf(SystemMessage);
    expect(messages[1]).toBeInstanceOf(SystemMessage);
    expect(messages[2]).toBeInstanceOf(HumanMessage);
    expect(messages[3]).toBeInstanceOf(AIMessage);
    expect(messages[4]).toBeInstanceOf(HumanMessage);
    expect(messages.map(({ content }) => content)).toEqual([
      expect.stringContaining('企业员工服务助手'),
      'stored system context',
      'old user message',
      'old assistant reply',
      'new user message',
    ]);
  });

  it('keeps only the newest bounded history without dropping the latest user message', () => {
    const history = Array.from({ length: MAX_HISTORY_MESSAGES + 5 }, (_, index) => ({
      role: 'user' as const,
      content: `${index}-${'x'.repeat(MAX_HISTORY_CHARACTERS / MAX_HISTORY_MESSAGES)}`,
    }));

    const messages = buildAgentInputMessages(history, 'latest');

    expect(messages.length).toBeLessThanOrEqual(MAX_HISTORY_MESSAGES + 2);
    expect(messages.at(-1)?.content).toBe('latest');
    expect(
      messages.some(({ content }) => typeof content === 'string' && content.startsWith('0-')),
    ).toBe(false);
  });

  it('resolves a yearless travel range to the nearest future dates before invoking the model', () => {
    const content = '帮我起草一个 3 月 10 日到 12 日去北京的差旅申请';
    const messages = buildAgentInputMessages([], content, new Date('2026-12-05T00:00:00.000Z'));

    expect(messages[0]).toBeInstanceOf(SystemMessage);
    expect(messages[0]?.content).toEqual(expect.stringContaining('2026-12-05'));
    expect(messages[0]?.content).toEqual(expect.stringContaining('2027-03-10'));
    expect(messages[0]?.content).toEqual(expect.stringContaining('2027-03-12'));
    expect(messages.at(-1)?.content).toBe(content);
  });

  it('uses the Asia/Shanghai calendar date around UTC midnight', () => {
    const messages = buildAgentInputMessages(
      [],
      '安排 12 月 6 日到 7 日出差',
      new Date('2026-12-06T16:30:00.000Z'),
    );

    expect(messages[0]?.content).toEqual(expect.stringContaining('当前日期为 2026-12-07'));
    expect(messages[0]?.content).toEqual(expect.stringContaining('2027-12-06'));
    expect(messages[0]?.content).toEqual(expect.stringContaining('2027-12-07'));
  });
});

describe('AgentRuntimeService', () => {
  it('runs the graph once and returns the final assistant answer with streamed events', async () => {
    const provider = createProvider([new AIMessage('这是最终回答')]);
    const runtime = new AgentRuntimeService(provider, new ToolRegistry());
    const events: unknown[] = [];

    const result = await runtime.run({
      history: [{ role: 'user', content: '历史问题' }],
      content: '当前问题',
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result).toEqual({
      content: '这是最终回答',
      intent: 'general_chat',
      toolCallCount: 0,
    });
    const invokedMessages = provider.invokeAgent.mock.calls[0]?.[0];
    expect(invokedMessages?.filter((message) => message instanceof HumanMessage)).toHaveLength(2);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'run_started' }),
        { type: 'agent_status', node: 'intent_router', message: '正在分析问题' },
        { type: 'token', content: '这是最终回答' },
      ]),
    );
  });

  it('emits tool lifecycle events from a real ToolNode loop', async () => {
    const provider = createProvider([
      new AIMessage({
        content: '',
        tool_calls: [
          {
            id: 'budget-call',
            name: 'calculate_travel_budget',
            args: {
              days: 2,
              hotelDailyBudget: 500,
              transportBudget: 800,
              mealDailyBudget: 100,
            },
            type: 'tool_call',
          },
        ],
      }),
      new AIMessage('预算合计 2000 元'),
    ]);
    provider.classifyIntent.mockResolvedValue('travel_request');
    const runtime = new AgentRuntimeService(provider, new ToolRegistry());
    const events: unknown[] = [];

    const result = await runtime.run({
      history: [],
      content: '计算两天预算',
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.toolCallCount).toBe(1);
    expect(events).toEqual(
      expect.arrayContaining([
        {
          type: 'tool_started',
          name: 'calculate_travel_budget',
          label: '正在计算差旅预算',
        },
        {
          type: 'tool_completed',
          name: 'calculate_travel_budget',
          label: '差旅预算计算完成',
        },
      ]),
    );
  });

  it('never emits intermediate model text attached to a tool request', async () => {
    const provider = createProvider([
      new AIMessage({
        content: '这是工具调用前的内部说明，不应发送给客户端',
        tool_calls: [
          {
            id: 'budget-call',
            name: 'calculate_travel_budget',
            args: {
              days: 2,
              hotelDailyBudget: 500,
              transportBudget: 800,
              mealDailyBudget: 100,
            },
            type: 'tool_call',
          },
        ],
      }),
      new AIMessage('预算合计 2000 元'),
    ]);
    provider.classifyIntent.mockResolvedValue('travel_request');
    const runtime = new AgentRuntimeService(provider, new ToolRegistry());
    const tokens: string[] = [];

    await runtime.run({
      history: [],
      content: '计算两天预算',
      onEvent: (event) => {
        if (event.type === 'token') tokens.push(event.content);
      },
    });

    expect(tokens.join('')).toBe('预算合计 2000 元');
    expect(tokens.join('')).not.toContain('内部说明');
  });
});
