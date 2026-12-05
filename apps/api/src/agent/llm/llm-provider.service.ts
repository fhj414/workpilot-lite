import type { BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { agentIntentSchema, type AgentIntent } from '../graph/agent.state.js';

const intentResultSchema = z.object({
  intent: agentIntentSchema.describe('The single best category for the latest employee message.'),
});

export interface AgentModelProvider {
  classifyIntent(messages: BaseMessage[], signal?: AbortSignal): Promise<AgentIntent>;
  invokeAgent(
    messages: BaseMessage[],
    tools: StructuredToolInterface[],
    signal?: AbortSignal,
  ): Promise<BaseMessage>;
}

export const AGENT_MODEL_PROVIDER = Symbol('AGENT_MODEL_PROVIDER');

export class LLMConfigurationError extends ServiceUnavailableException {
  constructor(readonly missingVariables: string[]) {
    super(`缺少模型配置：${missingVariables.join('、')}`);
    this.name = 'LLMConfigurationError';
  }
}

@Injectable()
export class LLMProviderService implements AgentModelProvider {
  constructor(private readonly configService: ConfigService) {}

  async classifyIntent(messages: BaseMessage[], signal?: AbortSignal): Promise<AgentIntent> {
    const structuredModel = this.createModel()
      .withStructuredOutput(intentResultSchema, {
        name: 'route_employee_intent',
        strict: true,
      })
      .withConfig({ tags: ['nostream', 'intent-router'] });
    const result = await structuredModel.invoke(messages, signal ? { signal } : undefined);
    return result.intent;
  }

  async invokeAgent(
    messages: BaseMessage[],
    tools: StructuredToolInterface[],
    signal?: AbortSignal,
  ): Promise<BaseMessage> {
    const model = this.createModel();
    const runnable =
      tools.length === 0
        ? model.withConfig({ tags: ['agent-answer'] })
        : model
            .bindTools(tools, { strict: true, tool_choice: 'auto' })
            .withConfig({ tags: ['agent-answer'] });
    return runnable.invoke(messages, signal ? { signal } : undefined);
  }

  private createModel(): ChatOpenAI {
    const apiKey = this.configService.get<string>('LLM_API_KEY')?.trim();
    const model = this.configService.get<string>('LLM_MODEL')?.trim();
    const missingVariables = [...(apiKey ? [] : ['LLM_API_KEY']), ...(model ? [] : ['LLM_MODEL'])];

    if (missingVariables.length > 0) {
      throw new LLMConfigurationError(missingVariables);
    }

    if (!apiKey || !model) {
      throw new LLMConfigurationError(['LLM_API_KEY', 'LLM_MODEL']);
    }

    const baseURL = this.configService.get<string>('LLM_BASE_URL')?.trim();
    const options = {
      apiKey,
      model,
      temperature: 0,
      timeout: this.configService.get<number>('LLM_TIMEOUT_MS') ?? 30_000,
      maxRetries: this.configService.get<number>('LLM_MAX_RETRIES') ?? 2,
      useResponsesApi: false,
      ...(baseURL ? { configuration: { baseURL } } : {}),
    };

    return new ChatOpenAI(options);
  }
}
