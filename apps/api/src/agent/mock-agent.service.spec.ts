import { describe, expect, it } from 'vitest';
import { MockAgentService } from './mock-agent.service.js';

describe('MockAgentService', () => {
  it('returns a deterministic mock reply that acknowledges the user content', async () => {
    const service = new MockAgentService();

    const first = await service.generateReply('hello');
    const second = await service.generateReply('hello');

    expect(first).toBe(second);
    expect(first).toContain('hello');
    expect(first).toContain('模拟');
  });
});
