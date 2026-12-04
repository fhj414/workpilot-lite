import { Module } from '@nestjs/common';
import { AgentRuntimeService } from './agent-runtime.service.js';
import { AGENT_MODEL_PROVIDER, LLMProviderService } from './llm/llm-provider.service.js';
import { ToolRegistry } from './tools/tool-registry.js';

@Module({
  providers: [
    LLMProviderService,
    {
      provide: AGENT_MODEL_PROVIDER,
      useExisting: LLMProviderService,
    },
    ToolRegistry,
    AgentRuntimeService,
  ],
  exports: [AgentRuntimeService],
})
export class AgentModule {}
