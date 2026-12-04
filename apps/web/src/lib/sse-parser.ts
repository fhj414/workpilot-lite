export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

export type SseEventHandler = (event: ParsedSseEvent) => void | Promise<void>;

async function parseEventBlock(block: string, onEvent: SseEventHandler): Promise<void> {
  if (!block.trim()) return;

  let event = 'message';
  const dataLines: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;
    const separator = line.indexOf(':');
    const field = separator === -1 ? line : line.slice(0, separator);
    let value = separator === -1 ? '' : line.slice(separator + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') event = value;
    if (field === 'data') dataLines.push(value);
  }

  if (dataLines.length === 0) return;
  const rawData = dataLines.join('\n');
  let data: unknown;
  try {
    data = JSON.parse(rawData) as unknown;
  } catch {
    throw new Error(`收到无法解析的 SSE 数据（${event}）`);
  }

  await onEvent({ event, data });
}

export async function parseSseStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: SseEventHandler,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let match = /\r?\n\r?\n/.exec(buffer);
      while (match?.index !== undefined) {
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        await parseEventBlock(block, onEvent);
        match = /\r?\n\r?\n/.exec(buffer);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) await parseEventBlock(buffer, onEvent);
  } finally {
    reader.releaseLock();
  }
}
