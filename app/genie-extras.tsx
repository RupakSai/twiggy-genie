'use client';

import { indiaTime } from '@/lib/india-time';

import { useEffect, useState } from 'react';
import { Bike, Volume2, VolumeX } from 'lucide-react';
import { type Order } from './order-ui';
import { money } from './food';

const stages = [
  ['PLACED', 'Order placed'], ['ACCEPTED', 'Restaurant accepted your order'],
  ['PREPARING', 'The restaurant is preparing your food'], ['OUT_FOR_DELIVERY', 'Your order is out for delivery'],
  ['DELIVERED', 'Your order was delivered'],
];
const terminal = (status: string) => status === 'DELIVERED' || status === 'CANCELLED';

export function ConversationTracking({ id }: { id: string }) {
  const [order, setOrder] = useState<Order>();
  const [stale, setStale] = useState(false);
  const [checked, setChecked] = useState<Date>();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const done = !!order && terminal(order.status);
  useEffect(() => {
    if (done) return;
    let current: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    async function read() {
      clearTimeout(timer);
      if (document.hidden || current) return;
      current = new AbortController();
      let finished = false;
      try {
        const response = await fetch('/api/order-status/' + id, { cache: 'no-store', signal: current.signal });
        if (!response.ok) throw new Error();
        const next: Order = await response.json();
        if (active) { setOrder(next); setStale(false); setChecked(new Date()); }
        finished = terminal(next.status);
      } catch { if (active) setStale(true); }
      finally {
        current = undefined;
        if (active && !finished) timer = setTimeout(read, 5000);
      }
    }
    void read();
    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      active = false; clearTimeout(timer); current?.abort();
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [id, done]);
  async function cancel() {
    setCancelling(true); setError('');
    try {
      const response = await fetch('/api/tools/cancel_order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: id }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Couldn’t cancel the order.');
      setOrder(body); setChecked(new Date()); setConfirming(false);
    } catch (error) { setError(error instanceof Error ? error.message : 'Couldn’t cancel the order.'); }
    finally { setCancelling(false); }
  }
  if (!order) return <p className="field-note" role="status">{stale ? 'Tracking temporarily unavailable. Reconnecting…' : 'Checking the latest order status…'}</p>;
  const progress = stages.findIndex(([status]) => status === order.status);
  const items = order.details?.items ?? [];
  const restaurants = [...new Set(items.flatMap(item => item.restaurant_name ?? []))];
  const arrival = new Date(new Date(order.placed_at).getTime() + order.eta_minutes * 60_000);
  return <section className="conversation-tracking" aria-label="Live order tracking">
    <header><Bike size={19} /><div><strong role="status">{stages[progress]?.[1] ?? 'Order cancelled'}</strong><small>Order {order.order_id.slice(0, 8)} · {restaurants.join(', ')}</small></div></header>
    {!done && <p>Estimated arrival {indiaTime(arrival)}</p>}
    <ul>{items.map(item => <li key={item.id}>{item.quantity} × {item.name}</li>)}</ul>
    {progress >= 0 && <ol className="chat-delivery-progress" aria-label="Delivery progress">{['Placed', 'Accepted', 'Preparing', 'On the way', 'Delivered'].map((label, index) =>
      <li key={label} data-reached={index <= progress} aria-current={index === progress ? 'step' : undefined}>{label}</li>)}</ol>}
    <small>{stale ? 'Connection interrupted. Reconnecting…' : checked ? 'Last checked ' + indiaTime(checked) : ''}</small>
    {['PLACED', 'ACCEPTED'].includes(order.status) && (confirming ? <div className="tracking-actions">
      <button className="text-button" disabled={cancelling} onClick={() => setConfirming(false)}>Keep order</button>
      <button className="text-button" disabled={cancelling} onClick={() => void cancel()}>Yes, cancel order</button>
    </div> : <button className="text-button" onClick={() => setConfirming(true)}>Cancel order</button>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}

type Memory = { enabled: boolean; count: number; dishes: string[]; cuisines: string[]; restaurants: string[]; spice: string | null; spend: number[] | null };
export function FoodMemorySettings({ access }: { access: (body?: { action: 'clear' } | { action: 'toggle'; enabled: boolean }, signal?: AbortSignal) => Promise<Memory> }) {
  const [memory, setMemory] = useState<Memory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void access(undefined, controller.signal).then(setMemory).catch(() => { if (!controller.signal.aborted) setError('Couldn’t load food preferences.'); });
    return () => controller.abort();
  }, [access]);
  async function update(body: { action: 'clear' } | { action: 'toggle'; enabled: boolean }) {
    setBusy(true); setError('');
    try { setMemory(await access(body)); setConfirming(false); }
    catch { setError('Couldn’t update food preferences. Try again.'); }
    finally { setBusy(false); }
  }
  return <details className="food-memory"><summary>Food personalization</summary>
    <p className="field-note">Genie can use completed orders to suggest meals. Your current restrictions always apply.</p>
    {memory && <>
      <label className="check"><input type="checkbox" checked={memory.enabled} disabled={busy} onChange={event => void update({ action: 'toggle', enabled: event.target.checked })} /> Personalize from completed orders</label>
      {memory.count > 0 ? <dl>
        <dt>Frequently ordered</dt><dd>{memory.dishes.join(', ')}</dd>
        <dt>Preferred cuisines</dt><dd>{memory.cuisines.join(', ') || 'Unavailable'}</dd>
        <dt>Typical order total</dt><dd>{memory.spend?.map(value => money.format(value)).join('–')}</dd>
        <dt>Restaurants</dt><dd>{memory.restaurants.join(', ')}</dd>
        <dt>Typical spice</dt><dd>{memory.spice}/5</dd>
      </dl> : <p className="field-note">{memory.enabled ? 'Completed orders will build your preferences.' : 'Personalized recommendations are off.'}</p>}
      {confirming ? <div className="tracking-actions"><button type="button" className="text-button" disabled={busy} onClick={() => void update({ action: 'clear' })}>Clear food memory</button>
        <button type="button" className="text-button" onClick={() => setConfirming(false)}>Keep memory</button></div>
        : <button type="button" className="text-button" disabled={busy} onClick={() => setConfirming(true)}>Clear inferred preferences</button>}
    </>}
    {error && <p role="alert">{error}</p>}
  </details>;
}

export function ReadReply({ text }: { text: string }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => { if (playing) window.speechSynthesis?.cancel(); }, [playing]);
  function toggle() {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    if (playing) { setPlaying(false); return; }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-IN';
    speech.onend = speech.onerror = () => setPlaying(false);
    window.speechSynthesis.speak(speech);
    setPlaying(true);
  }
  return <button className="text-button reply-audio" onClick={toggle} aria-label={playing ? 'Stop reading' : 'Read reply aloud'}>
    {playing ? <VolumeX size={16} /> : <Volume2 size={16} />}
  </button>;
}
