import Image from 'next/image';
import type { Conversation } from '@/lib/types';
import { ConversationList } from './conversation-list';

interface SidebarProps {
  conversations: Conversation[];
  selectedId: string | null;
  isLoading: boolean;
  isCreating: boolean;
  error: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
}

export function Sidebar({
  conversations,
  selectedId,
  isLoading,
  isCreating,
  error,
  onSelect,
  onCreate,
}: SidebarProps) {
  return (
    <aside className="flex min-h-0 flex-col border-b border-slate-800 bg-slate-950 px-4 py-5 text-white md:w-72 md:shrink-0 md:border-r md:border-b-0 lg:w-80">
      <div className="flex items-center gap-3 px-1">
        <Image src="/workpilot-mark.svg" alt="" width={38} height={38} priority />
        <div>
          <p className="text-[11px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">
            Enterprise AI
          </p>
          <p className="mt-0.5 text-lg font-semibold tracking-tight">WorkPilot Lite</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onCreate}
        disabled={isCreating}
        className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white shadow-lg shadow-indigo-950/30 transition-colors hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          ＋
        </span>
        {isCreating ? '正在创建' : '新建会话'}
      </button>

      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-xs leading-5 text-rose-200"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-6 min-h-0 md:flex-1 md:overflow-y-auto">
        <p className="mb-2 px-3 text-[11px] font-semibold tracking-[0.16em] text-slate-500 uppercase">
          历史会话
        </p>
        <ConversationList
          conversations={conversations}
          selectedId={selectedId}
          isLoading={isLoading}
          onSelect={onSelect}
        />
      </div>

      <div className="mt-5 hidden border-t border-white/8 pt-4 md:block">
        <div className="flex items-center gap-2.5 px-2 text-xs text-slate-400">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,0.08)]" />
          Demo 身份 · 仅限本地开发
        </div>
      </div>
    </aside>
  );
}
