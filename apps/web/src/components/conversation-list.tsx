import type { Conversation } from '@/lib/types';

interface ConversationListProps {
  conversations: Conversation[];
  selectedId: string | null;
  isLoading: boolean;
  onSelect: (id: string) => void;
}

export function ConversationList({
  conversations,
  selectedId,
  isLoading,
  onSelect,
}: ConversationListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2" aria-label="正在加载历史会话">
        <div className="h-14 animate-pulse rounded-xl bg-white/8" />
        <div className="h-14 animate-pulse rounded-xl bg-white/8" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return (
      <p className="px-3 py-5 text-sm leading-6 text-slate-400">还没有会话，开始第一项工作吧。</p>
    );
  }

  return (
    <nav aria-label="历史会话" className="space-y-1.5">
      {conversations.map((conversation) => {
        const selected = conversation.id === selectedId;
        return (
          <button
            key={conversation.id}
            type="button"
            aria-current={selected ? 'page' : undefined}
            onClick={() => onSelect(conversation.id)}
            className={`group w-full rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              selected
                ? 'border-indigo-400/35 bg-indigo-500/18 text-white'
                : 'border-transparent text-slate-300 hover:border-white/8 hover:bg-white/6 hover:text-white'
            }`}
          >
            <span className="block truncate text-sm font-medium">{conversation.title}</span>
            <span className="mt-1 block text-xs text-slate-500 group-aria-[current=page]:text-indigo-200/70">
              {new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(
                new Date(conversation.updatedAt),
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
