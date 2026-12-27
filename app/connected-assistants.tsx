'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Link2 } from 'lucide-react';

type Credential = { id: string; name: string; createdAt: string; expiresAt: string; lastUsedAt: string | null };
export type TokenAction = { op: 'create'; name: string; replaceId?: string } | { op: 'revoke'; id: string };
export type AssistantSettings = { tokens: Credential[]; publicUrl: string | null; assistantUrl: string | null };
const date = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ConnectedAssistants({ account, load, change, onOrders }: {
  account: string;
  load: (signal?: AbortSignal) => Promise<AssistantSettings>;
  change: (action: TokenAction) => Promise<{ token?: string }>;
  onOrders: () => void;
}) {
  const [settings, setSettings] = useState<AssistantSettings>();
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [replace, setReplace] = useState<Credential | null>(null);
  const [revoke, setRevoke] = useState<Credential | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(setSettings).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Couldn’t load access tokens.');
    });
    return () => controller.abort();
  }, [load, attempt]);

  async function submit(action: TokenAction) {
    if (saving) return;
    setSaving(true); setError(''); setNotice(''); setToken('');
    try {
      const result = await change(action);
      setToken(result.token ?? '');
      setName(''); setReplace(null); setRevoke(null);
      setNotice(action.op === 'create' ? 'Access token created.' : 'Access token revoked.');
      setSettings(await load());
    } catch (error) { setError(error instanceof Error ? error.message : 'Couldn’t update your tokens.'); }
    finally { setSaving(false); }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ op: 'create', name, replaceId: replace?.id });
  }

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setNotice(`${label} copied.`); }
    catch { setNotice('Copy is unavailable. Select the value and copy it manually.'); }
  }

  const endpoint = settings?.publicUrl ?? 'http://127.0.0.1:3000/mcp';
  const claudeEndpoint = settings?.assistantUrl;
  return <section className="assistant-settings">
    <span className="location-symbol"><Link2 size={22} /></span>
    <h2>Connected assistants</h2>
    <p className="subtitle">Linked Twiggy account <strong>{account}</strong>. This account owns the cart and orders used by your assistant.</p>
    <p>Assistants can prepare a simulated order. You sign in to Twiggy to review and place it. Track it in <button className="text-button" onClick={onOrders}>Your orders</button>, including after an incognito chat closes.</p>
    <label>MCP server URL<input readOnly value={endpoint} onFocus={event => event.currentTarget.select()} /></label>
    <button className="text-button" onClick={() => void copy(endpoint, 'MCP URL')}><Copy size={15} /> Copy MCP URL</button>
    {!settings?.publicUrl && <p className="field-note">This URL is for local clients. Claude’s cloud connector needs a public HTTPS URL.</p>}
    <details><summary>Set up Claude</summary><ol>
      <li>Create a personal token below.</li>
      <li>In an individual Claude account, open Connectors and choose + Add → Add custom connector. Name it Twiggy Genie.</li>
      <li>Enter {claudeEndpoint ? <><code>{claudeEndpoint}</code>{' '}<button className="text-button" onClick={() => void copy(claudeEndpoint, 'Claude MCP URL')}><Copy size={15} /> Copy Claude URL</button>.</> : 'the public HTTPS MCP URL on port 443.'} Select API key sign-in and choose Authorization: Bearer.</li>
      <li>Paste the token in the credential field. Claude adds the Bearer prefix. Click Add, then enable Twiggy from the conversation’s Connectors menu.</li>
    </ol><p className="field-note">For Team or Enterprise, an authorized owner adds the Web connector from Organization settings. A personal Twiggy token grants access to one account. Keep it out of shared connector credentials.</p><a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">Claude’s official setup guide</a></details>
    <details><summary>Other MCP clients and ChatGPT</summary><p>For a compatible client, choose Streamable HTTP and set the Authorization header to Bearer followed by your personal token. Test with MCP Inspector or an MCP SDK client.</p>
      <p>ChatGPT’s custom MCP setup uses OAuth for authenticated servers. Twiggy currently issues personal bearer tokens.</p><a href="https://developers.openai.com/api/docs/guides/custom-mcp-server">ChatGPT’s official setup guide</a></details>
    <h3>Personal access tokens</h3>
    <p className="field-note">Tokens created here expire after 30 days. Copy your new token now and use it in your client’s credential field. Keep it out of conversations.</p>
    {!settings && !error && <p role="status">Loading access tokens…</p>}
    {!settings && error && <button className="secondary" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button>}
    {settings && <form className="token-generation" onSubmit={generate}>
      <label>{replace ? `Replacement name for ${replace.name}` : 'Token name'}<input value={name} onChange={event => setName(event.target.value)} placeholder="e.g. MCP Inspector" maxLength={60} required /></label>
      <button className="primary" disabled={saving || !name.trim()}>{saving ? 'Saving…' : replace ? 'Revoke and replace' : 'Create access token'}</button>
      {replace && <button className="text-button" type="button" disabled={saving} onClick={() => { setReplace(null); setName(''); }}>Cancel replacement</button>}
    </form>}
    {token && <div className="new-mcp-token"><label>New token · shown once<input readOnly value={token} onFocus={event => event.currentTarget.select()} /></label><button className="text-button" onClick={() => void copy(token, 'Access token')}><Copy size={15} /> Copy token</button></div>}
    {!!settings?.tokens.length && <ul className="personal-tokens">{settings.tokens.map(item => <li key={item.id}>
      <strong>{item.name}</strong>
      <span>Created {date.format(new Date(item.createdAt))} · Expires {date.format(new Date(item.expiresAt))}</span>
      <span>{item.lastUsedAt ? `Last used ${date.format(new Date(item.lastUsedAt))}` : 'No recorded use'}</span>
      <div>
        {revoke?.id === item.id ? <><button className="text-button" disabled={saving} onClick={() => void submit({ op: 'revoke', id: item.id })}>Confirm revoke</button><button className="text-button" onClick={() => setRevoke(null)}>Keep token</button></>
          : <><button className="text-button" disabled={saving} onClick={() => setRevoke(item)}>Revoke {item.name}</button><button className="text-button" disabled={saving} onClick={() => { setReplace(item); setName(item.name); }}>Replace {item.name}</button></>}
      </div>
    </li>)}</ul>}
    {error && <p className="feedback error" role="alert">{error}</p>}
    {notice && <p className="feedback" role="status">{notice}</p>}
  </section>;
}
