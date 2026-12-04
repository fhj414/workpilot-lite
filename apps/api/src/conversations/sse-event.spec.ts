import { describe, expect, it } from 'vitest';
import { serializeSseEvent } from './sse-event.js';

describe('serializeSseEvent', () => {
  it('uses named SSE events, JSON data, and a blank-line terminator', () => {
    expect(serializeSseEvent('token', { content: '你好\nWorkPilot', sequence: 2 })).toBe(
      'event: token\ndata: {"content":"你好\\nWorkPilot","sequence":2}\n\n',
    );
  });
});
