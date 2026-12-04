import type { AgentActivity as AgentActivityState } from '@/hooks/use-messages';

export function AgentActivity({ activity }: { activity: AgentActivityState }) {
  return (
    <div
      role="status"
      aria-label="Agent 执行状态"
      className="mx-5 mt-4 flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/80 px-4 py-3 text-sm text-indigo-800 md:mx-8"
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-50" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-indigo-500" />
      </span>
      <span className="font-medium">{activity.message}</span>
      {activity.kind === 'tool' ? (
        <span className="ml-auto rounded-full bg-white px-2 py-1 text-[10px] font-semibold tracking-wide text-indigo-500 uppercase">
          Tool
        </span>
      ) : null}
    </div>
  );
}
