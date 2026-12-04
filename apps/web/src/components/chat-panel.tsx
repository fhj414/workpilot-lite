import type { Conversation, Message } from '@/lib/types';
import type { AgentActivity as AgentActivityState } from '@/hooks/use-messages';
import { AgentActivity } from './agent-activity';
import { MessageComposer } from './message-composer';
import { MessageList } from './message-list';

interface ChatPanelProps {
  conversation: Conversation | null;
  messages: Message[];
  isLoading: boolean;
  isSending: boolean;
  error: string | null;
  agentActivity: AgentActivityState | null;
  onSend: (content: string) => Promise<boolean>;
}

export function ChatPanel({
  conversation,
  messages,
  isLoading,
  isSending,
  error,
  agentActivity,
  onSend,
}: ChatPanelProps) {
  if (!conversation) {
    return (
      <main className="relative flex min-h-[32rem] flex-1 items-center justify-center overflow-hidden bg-slate-50 px-6 py-14">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(99,102,241,0.12),transparent_36%)]" />
        <section className="relative max-w-xl text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-950 text-2xl font-bold text-white shadow-xl shadow-indigo-200">
            W
          </div>
          <p className="mt-7 text-xs font-semibold tracking-[0.2em] text-indigo-600 uppercase">
            Your enterprise copilot
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 md:text-4xl">
            欢迎使用 WorkPilot
          </h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-slate-500">
            创建或选择一个会话，把零散任务变成清晰、可追踪的协作过程。
          </p>
          <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
            {['梳理工作重点', '生成执行摘要', '沉淀历史上下文'].map((item, index) => (
              <div
                key={item}
                className="rounded-xl border border-slate-200 bg-white/80 px-4 py-3 text-xs font-medium text-slate-600 shadow-sm backdrop-blur"
              >
                <span className="mr-2 text-indigo-500">0{index + 1}</span>
                {item}
              </div>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-[36rem] min-w-0 flex-1 flex-col bg-slate-50">
      <header className="flex h-18 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 md:px-8">
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-slate-900">{conversation.title}</h1>
          <p className="mt-0.5 text-xs text-slate-400">LangGraph Agent · PostgreSQL 上下文</p>
        </div>
        <span className="ml-4 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
          在线
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {error ? (
          <div
            role="alert"
            className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 md:mx-8"
          >
            {error}
          </div>
        ) : null}
        {agentActivity ? <AgentActivity activity={agentActivity} /> : null}
        <MessageList messages={messages} isLoading={isLoading} />
      </div>
      <MessageComposer isSending={isSending} onSend={onSend} />
    </main>
  );
}
