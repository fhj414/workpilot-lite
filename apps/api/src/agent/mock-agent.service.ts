import { Injectable } from '@nestjs/common';

@Injectable()
export class MockAgentService {
  async generateReply(content: string): Promise<string> {
    return Promise.resolve(
      `这是 WorkPilot Lite Day 1 的模拟 AI 回复。我已收到你的消息：“${content}”。`,
    );
  }
}
