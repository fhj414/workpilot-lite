import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  type MessageContent,
} from '@langchain/core/messages';
import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createAgentGraph } from './graph/agent.graph.js';
import type { AgentIntent } from './graph/agent.state.js';
import { AGENT_MODEL_PROVIDER, type AgentModelProvider } from './llm/llm-provider.service.js';
import { AGENT_SYSTEM_PROMPT } from './prompts/system.prompt.js';
import { ToolRegistry } from './tools/tool-registry.js';
import type {
  AgentRuntimeEvent,
  AgentRuntimeInput,
  AgentRuntimeResult,
  StoredChatMessage,
} from './agent-runtime.types.js';

export const MAX_HISTORY_MESSAGES = 40;
export const MAX_HISTORY_CHARACTERS = 24_000;

const toolLabels: Record<string, { started: string; completed: string }> = {
  search_company_policy: {
    started: '正在查询企业制度',
    completed: '企业制度查询完成',
  },
  calculate_travel_budget: {
    started: '正在计算差旅预算',
    completed: '差旅预算计算完成',
  },
  prepare_travel_application: {
    started: '正在生成差旅申请草稿',
    completed: '差旅申请草稿已生成',
  },
};

function trimHistory(history: StoredChatMessage[]): StoredChatMessage[] {
  const newest = history.slice(-MAX_HISTORY_MESSAGES);
  const selected: StoredChatMessage[] = [];
  let remainingCharacters = MAX_HISTORY_CHARACTERS;

  for (const message of [...newest].reverse()) {
    if (remainingCharacters <= 0) break;
    if (message.content.length <= remainingCharacters) {
      selected.push(message);
      remainingCharacters -= message.content.length;
      continue;
    }

    if (selected.length === 0) {
      selected.push({ ...message, content: message.content.slice(-remainingCharacters) });
    }
    break;
  }

  return selected.reverse();
}

function toLangChainMessage(message: StoredChatMessage): BaseMessage {
  switch (message.role) {
    case 'user':
      return new HumanMessage(message.content);
    case 'assistant':
      return new AIMessage(message.content);
    case 'system':
      return new SystemMessage(message.content);
  }
}

export function buildAgentInputMessages(
  history: StoredChatMessage[],
  content: string,
): BaseMessage[] {
  return [
    new SystemMessage(AGENT_SYSTEM_PROMPT),
    ...trimHistory(history).map(toLangChainMessage),
    new HumanMessage(content),
  ];
}

function contentToText(content: MessageContent): string {
  if (typeof content === 'string') return content;
  return content
    .map((block) => {
      if (typeof block === 'string') return block;
      if ('text' in block && typeof block.text === 'string') return block.text;
      return '';
    })
    .join('');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBaseMessageArray(value: unknown): value is BaseMessage[] {
  return Array.isArray(value) && value.every((message) => message instanceof BaseMessage);
}

async function emit(input: AgentRuntimeInput, event: AgentRuntimeEvent): Promise<void> {
  await input.onEvent?.(event);
}

@Injectable()
export class AgentRuntimeService {
  constructor(
    @Inject(AGENT_MODEL_PROVIDER)
    private readonly modelProvider: AgentModelProvider,
    private readonly toolRegistry: ToolRegistry,
  ) {}

  async run(input: AgentRuntimeInput): Promise<AgentRuntimeResult> {
    input.signal?.throwIfAborted();
    await emit(input, { type: 'run_started', runId: randomUUID() });
    await emit(input, {
      type: 'agent_status',
      node: 'intent_router',
      message: '正在分析问题',
    });

    const graph = createAgentGraph({
      modelProvider: this.modelProvider,
      toolRegistry: this.toolRegistry,
    });
    const messages = buildAgentInputMessages(input.history, input.content);
    let intent: AgentIntent = 'general_chat';
    let toolCallCount = 0;
    let finalContent = '';
    let emittedToken = false;
    let pendingAgentTokens: string[] = [];

    const stream = await graph.stream(
      { messages },
      {
        streamMode: ['messages', 'updates', 'tools'],
        ...(input.signal ? { signal: input.signal } : {}),
      },
    );

    for await (const rawEntry of stream) {
      input.signal?.throwIfAborted();
      const [mode, chunk] = rawEntry as [string, unknown];

      if (mode === 'messages' && Array.isArray(chunk)) {
        const [messageChunk, metadata] = chunk as [unknown, unknown];
        const tags = isRecord(metadata) && Array.isArray(metadata.tags) ? metadata.tags : [];
        if (
          messageChunk instanceof BaseMessage &&
          tags.includes('agent-answer') &&
          contentToText(messageChunk.content)
        ) {
          pendingAgentTokens.push(contentToText(messageChunk.content));
        }
        continue;
      }

      if (mode === 'tools' && isRecord(chunk)) {
        const name = typeof chunk.name === 'string' ? chunk.name : 'unknown_tool';
        const label = toolLabels[name] ?? {
          started: `正在执行工具 ${name}`,
          completed: `工具 ${name} 执行完成`,
        };
        if (chunk.event === 'on_tool_start') {
          await emit(input, { type: 'tool_started', name, label: label.started });
        } else if (chunk.event === 'on_tool_end') {
          await emit(input, { type: 'tool_completed', name, label: label.completed });
          await emit(input, { type: 'agent_status', node: 'agent', message: '正在整理回答' });
        } else if (chunk.event === 'on_tool_error') {
          await emit(input, { type: 'tool_failed', name, label: `工具 ${name} 执行失败` });
        }
        continue;
      }

      if (mode !== 'updates' || !isRecord(chunk)) continue;

      for (const [node, rawUpdate] of Object.entries(chunk)) {
        if (!isRecord(rawUpdate)) continue;
        if (
          typeof rawUpdate.intent === 'string' &&
          ['policy_question', 'travel_request', 'general_chat'].includes(rawUpdate.intent)
        ) {
          intent = rawUpdate.intent as AgentIntent;
          await emit(input, { type: 'agent_status', node: 'agent', message: '正在整理回答' });
        }
        if (typeof rawUpdate.toolCallCount === 'number') {
          toolCallCount += rawUpdate.toolCallCount;
        }
        if (isBaseMessageArray(rawUpdate.messages)) {
          const lastMessage = rawUpdate.messages.at(-1);
          if (lastMessage instanceof AIMessage) {
            if ((lastMessage.tool_calls?.length ?? 0) === 0) {
              const text = contentToText(lastMessage.content);
              if (text) {
                finalContent = text;
                for (const token of pendingAgentTokens) {
                  emittedToken = true;
                  await emit(input, { type: 'token', content: token });
                }
              }
            }
            // Text from an invocation that requests a tool is internal reasoning/status,
            // not part of the final assistant response.
            pendingAgentTokens = [];
          }
        }

        if (node === 'blocked_tools') {
          await emit(input, {
            type: 'agent_status',
            node,
            message: '已拦截不允许的工具调用',
          });
        }
      }
    }

    if (!finalContent) {
      throw new Error('Agent 未生成最终回答');
    }
    if (!emittedToken) {
      await emit(input, { type: 'token', content: finalContent });
    }

    return { content: finalContent, intent, toolCallCount };
  }
}
