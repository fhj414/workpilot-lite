'use client';

import { useState, type FormEvent, type KeyboardEvent } from 'react';

interface MessageComposerProps {
  isSending: boolean;
  onSend: (content: string) => Promise<boolean>;
}

export function MessageComposer({ isSending, onSend }: MessageComposerProps) {
  const [draft, setDraft] = useState('');
  const isEmpty = draft.trim().length === 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isEmpty || isSending) return;
    if (await onSend(draft)) setDraft('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form
      onSubmit={submit}
      className="border-t border-slate-200 bg-white px-4 py-4 md:px-8 md:py-5"
    >
      <div className="mx-auto flex max-w-4xl items-end gap-3 rounded-2xl border border-slate-300 bg-white p-2 shadow-[0_12px_35px_rgba(15,23,42,0.08)] transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100">
        <textarea
          aria-label="输入消息"
          rows={1}
          value={draft}
          disabled={isSending}
          maxLength={8000}
          placeholder="向 WorkPilot 描述你的工作任务…"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          className="max-h-36 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-wait"
        />
        <button
          type="submit"
          aria-label={isSending ? '正在发送' : '发送消息'}
          disabled={isEmpty || isSending}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white transition-colors hover:bg-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
        >
          {isSending ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5 fill-none stroke-current"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 14-7-4 14-3-6-7-1Z" />
              <path strokeLinecap="round" d="m12 13 7-8" />
            </svg>
          )}
        </button>
      </div>
      <p className="mx-auto mt-2 max-w-4xl text-center text-[11px] text-slate-400">
        Enter 发送 · Shift + Enter 换行 · Day 2 LangGraph Agent
      </p>
    </form>
  );
}
