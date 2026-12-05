import { HumanMessage } from '@langchain/core/messages';
import { ConfigService } from '@nestjs/config';
import { HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { LLMConfigurationError, LLMProviderService } from './llm-provider.service.js';

function createService(configuration: Record<string, unknown>) {
  return new LLMProviderService(new ConfigService(configuration));
}

describe('LLMProviderService', () => {
  it('fails clearly before a network call when required model configuration is missing', async () => {
    const service = createService({ LLM_TIMEOUT_MS: 30_000, LLM_MAX_RETRIES: 2 });

    const error = await service
      .classifyIntent([new HumanMessage('hello')])
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toEqual(new LLMConfigurationError(['LLM_API_KEY', 'LLM_MODEL']));
    expect(error).toBeInstanceOf(LLMConfigurationError);
    expect((error as LLMConfigurationError).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });

  it('reports only missing configuration names and never configured secret values', async () => {
    const secret = 'super-secret-model-key';
    const service = createService({
      LLM_API_KEY: secret,
      LLM_TIMEOUT_MS: 30_000,
      LLM_MAX_RETRIES: 2,
    });

    const error = await service
      .classifyIntent([new HumanMessage('hello')])
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toEqual(new LLMConfigurationError(['LLM_MODEL']));
    expect(String(error)).not.toContain(secret);
  });
});
