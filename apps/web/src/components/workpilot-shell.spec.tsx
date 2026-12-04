import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkPilotApi } from '@/lib/api-client';
import type { CompletedAgentStreamEvent, Conversation, Message } from '@/lib/types';
import { WorkPilotShell } from './workpilot-shell';

const conversation: Conversation = {
  id: 'conversation-1',
  tenantId: 'demo-tenant',
  userId: 'demo-user',
  title: '周报整理',
  createdAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
};
const userMessage: Message = {
  id: 'message-1',
  conversationId: conversation.id,
  role: 'user',
  content: '整理本周进展',
  createdAt: '2026-12-03T10:01:00.000Z',
};
const assistantMessage: Message = {
  ...userMessage,
  id: 'message-2',
  role: 'assistant',
  content: '这是 WorkPilot 的模拟回复。',
};

function createApi(overrides: Partial<WorkPilotApi> = {}): WorkPilotApi {
  return {
    listConversations: vi.fn().mockResolvedValue([conversation]),
    createConversation: vi.fn().mockResolvedValue({
      ...conversation,
      id: 'conversation-2',
      title: '新会话',
    }),
    listMessages: vi.fn().mockResolvedValue([userMessage, assistantMessage]),
    createMessage: vi.fn().mockResolvedValue({ userMessage, assistantMessage }),
    streamMessage: vi.fn(async (_conversationId, _input, onEvent) => {
      const completed: CompletedAgentStreamEvent = {
        type: 'completed',
        userMessage,
        assistantMessage,
        intent: 'general_chat',
        toolCallCount: 0,
      };
      await onEvent(completed);
      return completed;
    }),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

afterEach(cleanup);

describe('WorkPilotShell', () => {
  it('loads history, shows welcome, and switches to persisted messages', async () => {
    const api = createApi();
    const user = userEvent.setup();
    render(<WorkPilotShell client={api} />);

    expect(screen.getByRole('heading', { name: '欢迎使用 WorkPilot' })).toBeInTheDocument();
    const history = await screen.findByRole('button', { name: /周报整理/ });
    expect(api.listConversations).toHaveBeenCalledOnce();

    await user.click(history);
    expect(await screen.findByLabelText('用户消息')).toHaveTextContent('整理本周进展');
    expect(screen.getByLabelText('AI 消息')).toHaveTextContent('这是 WorkPilot 的模拟回复。');
    expect(api.listMessages).toHaveBeenCalledWith(conversation.id);
  });

  it('creates and selects a new conversation', async () => {
    const api = createApi({ listMessages: vi.fn().mockResolvedValue([]) });
    const user = userEvent.setup();
    render(<WorkPilotShell client={api} />);
    await screen.findByRole('button', { name: /周报整理/ });

    await user.click(screen.getByRole('button', { name: '新建会话' }));

    expect(api.createConversation).toHaveBeenCalledOnce();
    expect(await screen.findByRole('heading', { name: '新会话' })).toBeInTheDocument();
    expect(api.listMessages).toHaveBeenCalledWith('conversation-2');
  });

  it('rejects whitespace locally and blocks duplicate pending submission', async () => {
    const pending = deferred<CompletedAgentStreamEvent>();
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>(
      async (_conversationId, _input, onEvent) => {
        const completed = await pending.promise;
        await onEvent(completed);
        return completed;
      },
    );
    const api = createApi({ streamMessage });
    const user = userEvent.setup();
    render(<WorkPilotShell client={api} />);
    await user.click(await screen.findByRole('button', { name: /周报整理/ }));
    const textbox = await screen.findByRole('textbox', { name: '输入消息' });

    await user.type(textbox, '   ');
    await user.click(screen.getByRole('button', { name: '发送消息' }));
    expect(streamMessage).not.toHaveBeenCalled();

    await user.clear(textbox);
    await user.type(textbox, '生成摘要');
    await user.click(screen.getByRole('button', { name: '发送消息' }));
    expect(screen.getByRole('button', { name: '正在发送' })).toBeDisabled();
    expect(textbox).toBeDisabled();
    expect(streamMessage).toHaveBeenCalledOnce();

    pending.resolve({
      type: 'completed',
      userMessage: { ...userMessage, id: 'message-3', content: '生成摘要' },
      assistantMessage: { ...assistantMessage, id: 'message-4', content: '摘要已生成。' },
      intent: 'general_chat',
      toolCallCount: 0,
    });
    expect(await screen.findByText('摘要已生成。')).toBeInTheDocument();
    expect(textbox).toHaveValue('');
    await waitFor(() => expect(api.listConversations).toHaveBeenCalledTimes(2));
  });

  it('shows an API error and preserves the draft', async () => {
    const api = createApi({
      streamMessage: vi.fn().mockRejectedValue(new Error('服务暂时不可用')),
    });
    const user = userEvent.setup();
    render(<WorkPilotShell client={api} />);
    await user.click(await screen.findByRole('button', { name: /周报整理/ }));
    const textbox = await screen.findByRole('textbox', { name: '输入消息' });

    await user.type(textbox, '不要丢失这段草稿');
    await user.click(screen.getByRole('button', { name: '发送消息' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('服务暂时不可用');
    await waitFor(() => expect(textbox).toHaveValue('不要丢失这段草稿'));
  });

  it('shows tool activity only when it arrives from the backend stream', async () => {
    const gate = deferred<void>();
    const streamMessage = vi.fn<WorkPilotApi['streamMessage']>(
      async (_conversationId, _input, onEvent) => {
        await onEvent({
          type: 'tool_started',
          name: 'search_company_policy',
          label: '正在查询企业制度',
        });
        await gate.promise;
        const completed: CompletedAgentStreamEvent = {
          type: 'completed',
          userMessage,
          assistantMessage,
          intent: 'policy_question',
          toolCallCount: 1,
        };
        await onEvent(completed);
        return completed;
      },
    );
    const api = createApi({ streamMessage });
    const user = userEvent.setup();
    render(<WorkPilotShell client={api} />);
    await user.click(await screen.findByRole('button', { name: /周报整理/ }));
    await user.type(await screen.findByRole('textbox', { name: '输入消息' }), '查询住宿制度');
    await user.click(screen.getByRole('button', { name: '发送消息' }));

    expect(await screen.findByRole('status', { name: 'Agent 执行状态' })).toHaveTextContent(
      '正在查询企业制度',
    );

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Agent 执行状态' })).not.toBeInTheDocument(),
    );
  });
});
