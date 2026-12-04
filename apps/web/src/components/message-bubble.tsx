import type { Message } from '@/lib/types';

const labels = {
  user: '用户消息',
  assistant: 'AI 消息',
  system: '系统消息',
} as const;

export function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';

  return (
    <article
      aria-label={labels[message.role]}
      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
    >
      {!isUser ? (
        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500 text-xs font-bold text-white shadow-sm">
          W
        </div>
      ) : null}
      <div
        className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm md:max-w-[72%] ${
          isUser
            ? 'rounded-br-md bg-slate-900 text-white'
            : message.role === 'system'
              ? 'border border-amber-200 bg-amber-50 text-amber-950'
              : 'rounded-bl-md border border-slate-200 bg-white text-slate-700'
        }`}
      >
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
      </div>
    </article>
  );
}

