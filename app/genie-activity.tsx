'use client';

import { useId, useState } from 'react';
import { Check, ChevronDown, CircleAlert, ListChecks, LoaderCircle } from 'lucide-react';
import type { ToolName } from '@/lib/contracts';

export type Trace = {
  name: ToolName | 'order_history';
  stage: 'start' | 'result';
  args?: Record<string, string | boolean | number>;
  duration_ms?: number;
  result?: { ok: boolean; data?: unknown; error?: { code?: string; message: string } };
};

const activityLabels: Record<Trace['name'], [string, string]> = {
  order_history: ['Reading your account orders', 'Checked order history'],
  search_restaurants: ['Checking nearby menus and delivery estimates', 'Searched nearby menus'],
  get_menu: ['Checking available dishes', 'Checked the menu'],
  add_to_cart: ['Updating your cart', 'Updated cart'],
  view_cart: ['Checking your cart', 'Checked cart'],
  preview_order: ['Preparing your order review', 'Prepared order review'],
  place_order: ['Placing your approved order', 'Placed approved order'],
  track_order: ['Checking delivery status', 'Checked delivery status'],
  cancel_order: ['Cancelling your order', 'Cancelled order'],
};

function resultSummary(trace: Trace | undefined) {
  const result = trace?.result;
  if (!result) return '';
  if (!result.ok) return result.error?.code ?? 'Tool error';
  const data = result.data as { restaurants?: unknown[]; dishes?: unknown[]; items?: unknown[]; discovery?: { reason: string }; status?: string } | undefined;
  if (data?.restaurants) return data.restaurants.length ? `${data.restaurants.length} ${data.restaurants.length === 1 ? 'menu' : 'menus'}` : data.discovery?.reason.replaceAll('_', ' ');
  if (data?.dishes) return `${data.dishes.length} ${data.dishes.length === 1 ? 'dish' : 'dishes'}`;
  if (data?.items) return `${data.items.length} cart ${data.items.length === 1 ? 'line' : 'lines'}`;
  return data?.status?.toLowerCase().replaceAll('_', ' ');
}

export function GenieActivity({ traces, running }: { traces: Trace[]; running: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const steps = traces.flatMap((trace, index) => trace.stage === 'start' ? [{
    trace, finish: traces[index + 1]?.stage === 'result' ? traces[index + 1] : undefined,
  }] : []);
  if (!steps.length) return null;
  const last = steps.at(-1)!;
  const pending = running && !last.finish;
  const failures = steps.filter(({ finish }) => !finish?.result?.ok && (finish || !running)).length;
  const label = pending ? activityLabels[last.trace.name][0]
    : failures ? `${failures} ${failures === 1 ? 'step needs' : 'steps need'} attention`
    : steps.length === 1 ? activityLabels[last.trace.name][1] : `${steps.length} steps completed`;
  const Icon = pending ? LoaderCircle : failures ? CircleAlert : ListChecks;
  return <section className="genie-activity" aria-label="Genie activity">
    <button className="activity-toggle" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(value => !value)}>
      <Icon size={15} className={pending ? 'spinner' : undefined} />
      <span role="status">{label}</span><ChevronDown size={14} className="activity-chevron" />
    </button>
    <div id={detailsId} className="activity-details" inert={!expanded}>
      <div><ol>{steps.map(({ trace, finish }, index) => {
        const active = !finish && running;
        const status = active ? 'Running' : !finish ? 'Interrupted' : finish.result?.ok ? 'Completed' : 'Failed';
        const StateIcon = active ? LoaderCircle : finish?.result?.ok ? Check : CircleAlert;
        const args = Object.entries(trace.args ?? {});
        return <li key={index}><StateIcon size={14} className={active ? 'spinner' : undefined} /><div>
          <strong>{finish?.result?.ok ? activityLabels[trace.name][1] : activityLabels[trace.name][0]}</strong>
          <div><code>{trace.name}</code> · {status}{finish?.duration_ms !== undefined && ` · ${finish.duration_ms} ms`}{resultSummary(finish) && ` · ${resultSummary(finish)}`}</div>
          {!!args.length && <small>{args.map(([key, value]) => `${key.replaceAll('_', ' ')} ${String(value)}`).join(' · ')}</small>}
        </div></li>;
      })}</ol></div>
    </div>
  </section>;
}
