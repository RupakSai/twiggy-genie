'use client';

import { indiaTime, indiaTimestamp } from '@/lib/india-time';

import { ArrowRight, BadgeCheck, Bike, ChevronRight, MapPin, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { dishPhoto, dishDiets, FoodPhoto, money, type Dish } from './food';

export type Cart = { items: (Dish & { quantity: number; line_total: number })[]; total: number; eta_minutes: number; subtotal: number;
  city: string; address: string; eta_uses_city_center?: boolean; problems: string[]; above_default_budget: boolean; high_value_acknowledgement_required: boolean };
export type Preview = Cart & { confirmation_id: string; expires_at: string };
export type Order = { order_id: string; status: string; total: number; eta_minutes: number; placed_at: string; details?: { items?: (Dish & { quantity: number })[]; address?: string; city?: string } };
export type Listed = { id: string; placedAt: string; total: number; status: string; restaurants: string[] };

const statusLabels: Record<string, string> = { PLACED: 'Order placed', ACCEPTED: 'Accepted', PREPARING: 'Preparing', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };

export function OrderReview({ preview, locked, ack, onAck, onPlace, onBack, account }: {
  preview: Preview; locked: boolean; ack: boolean; account?: string | null;
  onAck: (value: boolean) => void; onPlace: () => void; onBack: () => void;
}) {
  return <div className="preview">
    <strong><BadgeCheck size={17} /> Review your order</strong>
    {account && <p>Signed in as <b>{account}</b>. This order is simulated. No payment will be collected.</p>}
    <ul>{preview.items.map(item => <li key={item.id}><span>{item.quantity} × {item.name}{account && ` · ${item.restaurant_name}`}</span><b>{money.format(item.line_total)}</b></li>)}</ul>
    <p>{preview.address ? `${preview.address}, ` : ''}{preview.city} · {preview.eta_minutes} min{preview.eta_uses_city_center && ' estimated from city centre'}</p>
    <p>Payable total <b>{money.format(preview.total)}</b></p>
    {preview.high_value_acknowledgement_required && <label className="check"><input type="checkbox" checked={ack} onChange={event => onAck(event.target.checked)} /> I approve the total over ₹2,000.</label>}
    <button className="primary full" disabled={locked || (preview.high_value_acknowledgement_required && !ack)} onClick={onPlace}>Place order <ArrowRight size={16} /></button>
    <button className="text-button full" disabled={locked} onClick={onBack}>{account ? 'Back to orders' : 'Back to cart'}</button>
  </div>;
}

export function CartPanel({ cart, preview, count, locked, green, ack, onChange, onAck, onPlace, onReview, onBack, onDiscover }: {
  cart: Cart | null; preview: Preview | null; count: number; locked: boolean; green: boolean; ack: boolean;
  onChange: (id: string, quantity: number) => void; onAck: (value: boolean) => void;
  onPlace: () => void; onReview: () => void; onBack: () => void; onDiscover: () => void;
}) {
  return <>
    <div className="cart-title"><span className="cart-icon"><ShoppingBag size={19} /></span><div><h2>Your cart</h2><p>{count ? `${count} ${count === 1 ? 'item' : 'items'}` : '0 items'}</p></div></div>
    {cart?.items.length ? <>
      <div className="cart-items">{cart.items.map(item => <div className="cart-item" key={item.id}>
        <FoodPhoto photo={dishPhoto(item.name, green, item.diet, item.restaurant_id)} className="cart-photo" sizes="64px" /><div><strong>{item.name}</strong><small>{item.restaurant_name} · {money.format(item.price)} each</small><small>{item.jain_friendly ? 'Jain-friendly' : dishDiets[item.diet]}{item.allergens?.length ? ` · Contains ${item.allergens.join(', ').replaceAll('_', ' ')}` : ''}</small></div><b>{money.format(item.line_total)}</b>
        <div className="quantity"><button aria-label={'Decrease ' + item.name} disabled={locked} onClick={() => onChange(item.id, item.quantity - 1)}><Minus size={14} /></button><span key={item.quantity} className="changing-value">{item.quantity}</span><button aria-label={'Increase ' + item.name} disabled={locked || item.quantity >= 20} onClick={() => onChange(item.id, item.quantity + 1)}><Plus size={14} /></button><button className="remove-item" aria-label={'Remove ' + item.name} disabled={locked} onClick={() => onChange(item.id, 0)}><Trash2 size={14} /></button></div>
      </div>)}</div>
      <p className="cart-address"><MapPin size={16} /> {cart.address ? cart.address : `Set a delivery address in ${cart.city}`}</p>
      <div className="cart-summary"><span>Subtotal</span><b>{money.format(cart.subtotal)}</b><span>{cart.eta_uses_city_center ? 'Delivery estimate from city centre' : 'Estimated delivery'}</span><b>{cart.eta_minutes} min</b><span>Total</span><strong key={cart.total} className="changing-value">{money.format(cart.total)}</strong></div>
      {cart.above_default_budget && <p className="cart-warning">Above your default budget.</p>}
      {cart.problems.length > 0 && <p className="cart-warning">{cart.problems.join(' ')}</p>}
      {preview ? <OrderReview {...{ preview, locked, ack, onAck, onPlace, onBack }} />
        : <button className="primary full" disabled={locked || !!cart.problems.length} onClick={() => onReview()}>Review order <ArrowRight size={17} /></button>}
    </> : <div className="cart-empty"><div><ShoppingBag size={24} strokeWidth={1.6} /></div><strong>Your cart is empty</strong><p>Ask Genie for ideas or browse nearby restaurants.</p><button className="text-button" onClick={onDiscover}>Browse restaurants <ArrowRight size={15} /></button></div>}
  </>;
}

export function OrdersPanel({ order, orders, account, locked, onSignIn, onCancel, onMore, onTrack, children }: {
  order: Order | null; orders: Listed[]; account?: string | null; locked: boolean;
  onSignIn: () => void; onCancel: () => void; onMore?: () => void; onTrack: (id: string) => void; children?: React.ReactNode;
}) {
  return <section className="page-body orders-page"><h1>Your orders<span>.</span></h1>
          {account ? <p className="subtitle">Signed in as {account}</p> : <><p>Sign in to the Twiggy account linked to your assistant to review or track an order.</p><button className="secondary" onClick={onSignIn}>Sign in to Twiggy</button></>}
          {children}
          {order && <><article className="tracking">
            <div className="tracking-info"><p className="tracking-reference">Order {order.order_id.slice(0, 8).toUpperCase()}</p>
              <h2 key={order.status}>{statusLabels[order.status] ?? order.status}</h2>
              {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && <p>Estimated arrival {indiaTime(new Date(Date.parse(order.placed_at) + Math.max(75, order.eta_minutes * 60) * 1000))}</p>}
              <p>Simulated delivery</p>
            </div><span className="tracking-icon"><Bike size={48} strokeWidth={1.4} /></span>
          </article>
          {order.status !== 'CANCELLED' && <ol className="order-timeline" aria-label="Delivery progress">
            {Object.keys(statusLabels).slice(0, 5).map((status, index, steps) => <li key={status} className={index <= steps.indexOf(order.status) ? 'reached' : ''} aria-current={status === order.status ? 'step' : undefined}><span />{statusLabels[status]}</li>)}
          </ol>}
          {order.details?.items?.length ? <div className="order-details"><h3>{Array.from(new Set(order.details.items.map(item => item.restaurant_name).filter(Boolean))).join(' · ') || 'Order details'}</h3><p><MapPin size={16} /> {order.details.address || order.details.city}</p>{order.details.items.map(item => <div key={item.id}><span>{item.quantity} × {item.name}</span><strong>{money.format(item.price * item.quantity)}</strong></div>)}<div className="order-paid"><strong>Order total</strong><strong>{money.format(order.total)}</strong></div></div> : null}
          {['PLACED', 'ACCEPTED'].includes(order.status) && <button className="secondary cancel-order" disabled={locked} onClick={onCancel}>Cancel order</button>}
          </>}
          {orders.length > 0 && <h2 className="history-title">Order history</h2>}
          {orders.map(entry => <button className="order-history" key={entry.id} onClick={() => onTrack(entry.id)}>
            <span><strong>{entry.restaurants.join(' · ') || 'Order ' + entry.id.slice(0, 8).toUpperCase()}</strong><small>{indiaTimestamp(new Date(entry.placedAt))} · {statusLabels[entry.id === order?.order_id ? order.status : entry.status]}</small></span>
            <b>{money.format(entry.total / 100)}</b><ChevronRight size={17} /></button>)}
          {onMore && <button className="secondary" disabled={locked} onClick={onMore}>Load older orders</button>}
          {!!account && !orders.length && !order && !children && <p className="empty-line">No orders yet.</p>}
        </section>;
}
