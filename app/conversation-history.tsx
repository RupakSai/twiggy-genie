'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';

export type Thread = { id: string; title: string; createdAt: string; updatedAt: string };
export type ThreadPage = { conversations: Thread[]; next: number | null };

function groupTitle(value: string, now: Date) {
  const date = new Date(value);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const week = new Date(today);
  week.setDate(today.getDate() - 7);
  if (date >= today) return 'Today';
  if (date >= yesterday) return 'Yesterday';
  return date >= week ? 'Previous 7 days' : 'Older';
}

export function ConversationHistory({ active, disabled, revision, close, create, select, list, change }: {
  active: string | null; disabled: boolean; revision: number;
  close: () => void; create: () => void; select: (id: string) => void;
  list: (search: string, offset: number, signal?: AbortSignal) => Promise<ThreadPage>;
  change: (id: string, action: { op: 'rename'; title: string } | { op: 'delete' }) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<ThreadPage>({ conversations: [], next: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [intent, setIntent] = useState<{ thread: Thread; op: 'rename' | 'delete' } | null>(null);
  const listVersion = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    ++listVersion.current;
    const timer = window.setTimeout(() => {
      setLoading(true); setError('');
      void list(query.trim(), 0, controller.signal).then(data => {
        if (!controller.signal.aborted) setPage(data);
      }).catch(error => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Couldn’t load conversations.');
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, list, revision]);

  async function more() {
    if (page.next === null || loading) return;
    const version = ++listVersion.current;
    setLoading(true);
    try {
      const next = await list(query.trim(), page.next);
      if (listVersion.current !== version) return;
      setPage(current => ({ conversations: [...current.conversations, ...next.conversations.filter(thread => !current.conversations.some(other => other.id === thread.id))], next: next.next }));
    } catch { if (listVersion.current === version) setError('Couldn’t load older conversations.'); }
    finally { if (listVersion.current === version) setLoading(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || pending.current || !intent) return;
    const title = String(new FormData(event.currentTarget).get('title') ?? '');
    pending.current = true;
    setSaving(true); setError('');
    try {
      await change(intent.thread.id, intent.op === 'rename' ? { op: 'rename', title } : { op: 'delete' });
      setIntent(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Couldn’t update the conversation.');
    } finally { pending.current = false; setSaving(false); }
  }

  const now = new Date();
  const groups = Map.groupBy(page.conversations, item => groupTitle(item.updatedAt, now));
  return <div className="history-content">
    <header className="history-heading"><h2>Conversations</h2><button className="genie-nav history-close" aria-label="Close conversation history" onClick={close}><X size={18} /></button></header>
    <button className="secondary history-new" disabled={disabled} aria-label="Start a new conversation" onClick={create}><Plus size={17} /> New chat</button>
    <label className="history-search"><Search size={15} /><input aria-label="Search conversations" value={query} onChange={event => setQuery(event.target.value)} maxLength={100} placeholder="Search conversations" /></label>
    <div className="history-list" aria-busy={loading}>
      {error && <p className="feedback error" role="alert">{error}</p>}
      {!page.conversations.length && !loading && <p className="field-note">{query ? 'No conversations match.' : 'Your chats will appear here.'}</p>}
      {Array.from(groups, ([label, threads]) => <section key={label} className="history-group" aria-label={label}>
        <h3>{label}</h3>
        {threads.map(thread => <div key={thread.id} className={'history-row' + (thread.id === active ? ' current' : '')}>
          <button className="history-title-button" aria-current={thread.id === active ? 'true' : undefined} title={thread.title} disabled={disabled} onClick={() => select(thread.id)}>{thread.title}</button>
          <button className="history-icon" aria-label={`Rename ${thread.title}`} disabled={disabled} onClick={() => setIntent({ thread, op: 'rename' })}><Pencil size={14} /></button>
          <button className="history-icon" aria-label={`Delete ${thread.title}`} disabled={disabled} onClick={() => setIntent({ thread, op: 'delete' })}><Trash2 size={14} /></button>
          {intent?.thread.id === thread.id && <form className="history-action" onSubmit={event => void submit(event)}>
            {intent.op === 'rename'
              ? <label>Conversation name<input name="title" defaultValue={thread.title} maxLength={72} required autoFocus /></label>
              : <p>Delete this conversation and its messages?</p>}
            <div><button className="text-button" type="button" disabled={saving} onClick={() => setIntent(null)}>Keep conversation</button>
              <button className="primary" disabled={saving || disabled}>{intent.op === 'rename' ? 'Save name' : 'Delete conversation'}</button></div>
          </form>}
        </div>)}
      </section>)}
      {page.next !== null && <button className="text-button" disabled={loading} onClick={() => void more()}>More conversations</button>}
      {loading && <p className="field-note" role="status">Loading conversations…</p>}
    </div>
  </div>;
}
