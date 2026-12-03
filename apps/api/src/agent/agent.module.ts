import { Module } from '@nestjs/common';
import { MockAgentService } from './mock-agent.service.js';

@Module({
  providers: [MockAgentService],
  exports: [MockAgentService],
})
export class AgentModule {}
