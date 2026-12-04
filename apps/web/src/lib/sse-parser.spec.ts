import { describe, expect, it, vi } from 'vitest';
import { parseSseStream } from './sse-parser';

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

describe('parseSseStream', () => {
  it('parses named JSON events split across arbitrary network chunks and UTF-8 bytes', async () => {
    const encoded = new TextEncoder().encode(
      'event: agent_status\r\ndata: {"message":"正在分析问题"}\r\n\r\n' +
        'event: token\ndata: {"content":"你好"}\n\n',
    );
    const chunks = [
      encoded.slice(0, 7),
      encoded.slice(7, 31),
      encoded.slice(31, 48),
      encoded.slice(48, encoded.length - 2),
      encoded.slice(encoded.length - 2),
    ];
    const onEvent = vi.fn();

    await parseSseStream(streamFromChunks(chunks), onEvent);

    expect(onEvent.mock.calls).toEqual([
      [{ event: 'agent_status', data: { message: '正在分析问题' } }],
      [{ event: 'token', data: { content: '你好' } }],
    ]);
  });

  it('joins multiline data and processes a final event without a trailing separator', async () => {
    const stream = streamFromChunks([
      new TextEncoder().encode('event: note\ndata: {"first":1,\ndata: "second":2}'),
    ]);
    const events: unknown[] = [];

    await parseSseStream(stream, (event) => {
      events.push(event);
    });

    expect(events).toEqual([{ event: 'note', data: { first: 1, second: 2 } }]);
  });
});
