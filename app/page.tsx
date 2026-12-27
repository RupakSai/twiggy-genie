'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle, ChevronDown, ChevronRight, Clock3, Compass, CookingPot, Leaf, ListOrdered, LocateFixed, MapPin, Minus, PanelLeft, Plus, Search, ShoppingBag, SlidersHorizontal, Star, X } from 'lucide-react';
import Image from 'next/image';
import { flushSync } from 'react-dom';
import { CartPanel, OrderReview, OrdersPanel, type Cart, type Preview, type Order, type Listed } from './order-ui';
import { AddressBook, type AddressAction } from './address-book';
import { LocationForm, type Geocoder } from './location-form';
import { indiaTimestamp, nextOpening } from '@/lib/india-time';
import type { HistoryOrder } from '@/lib/order-history';
import { voiceLanguage, voiceLanguageKey } from './voice-input';
import { ConversationTracking, FoodMemorySettings, ReadReply } from './genie-extras';
import { GenieComposer, Mark } from './genie-composer';
import { ConversationHistory, type Thread, type ThreadPage } from './conversation-history';
import { ConnectedAssistants, type AssistantSettings, type TokenAction } from './connected-assistants';
import { GenieActivity, type Trace } from './genie-activity';
import { cuisinePhotos, dishPhoto, dishDiets, FoodPhoto, money, restaurantArtwork, type Dish } from './food';
import { allergens, cities, cuisines, diets, savedAddressInput, type ToolName, type Rules, type SavedAddress, type SavedAddressInput } from '@/lib/contracts';

type Profile = {
  id: string; name: string; city: string; address: string; email: string | null; activeAddressId: string | null; diet: string; allergens: string[];
  vegMode: 'off' | 'dishes' | 'restaurants'; budget: number | null; lat: number | null; lng: number | null;
};
type Restaurant = { id: string; name: string; cuisine: string; rating: number; open: boolean; open_hours: string;
  next_open_ist: string | null; enabled: boolean; pure_veg: boolean; distance_km: number; eta_minutes: number | null;
  serviceable: boolean; from_price?: number; dishes?: Dish[] };
type Discovery = { nearby: number; open_nearby: number; next_matching_open_ist: string | null; approximate_location: boolean; reason: string };
type Message = { id?: string; role: 'user' | 'assistant'; text: string; traces?: Trace[]; historical?: boolean };
type StoredThread = { conversation: Thread; messages: (Pick<Message, 'role' | 'text' | 'id'> & { activity?: Trace[]; status: string })[]; before: string | null };
type Retry = { requestId: string; conversationId: string | null; text: string };
function restoredMessages(thread: StoredThread): Message[] {
  return thread.messages.map(item => ({ id: item.id, role: item.role,
    text: item.status === 'pending' ? 'This reply is still running or was interrupted. Check your cart before sending the command again.' : item.text,
    traces: item.activity ?? undefined, historical: true }));
}
const welcomeKey = 'twiggy-welcome-seen';
const guestLocationKey = 'twiggy-guest-location';
const draftKey = 'twiggy-guest-draft';
const threadStorageKey = (userId: string) => `twiggy-active-chat-${userId}`;
type Panel = 'genie' | 'browse' | 'orders';
type ToolEvent = { type: 'conversation'; conversation: Thread } | { type: 'tool'; trace: Trace } | { type: 'text'; text: string; live?: boolean } | { type: 'error'; message: string } | { type: 'done' | 'usage' };

const sortLabels = { recommended: 'Recommended', distance: 'Nearest', rating: 'Top rated', eta: 'Fastest delivery', price: 'Lowest price' };
function lastSearchReason(traces: Trace[] = []) {
  const data = traces.findLast(trace => trace.result?.ok && trace.name === 'search_restaurants')?.result?.data as { discovery?: Discovery } | undefined;
  return data?.discovery?.reason;
}

const dietLabels: Record<string, string> = { veg: 'Vegetarian', jain: 'Jain', egg: 'Eggetarian', nonveg: 'Nonvegetarian' };
const prompts = [
  { title: 'Under ₹200', text: 'Find anything available under ₹200', Icon: ShoppingBag },
  { title: 'Quick delivery', text: 'What can arrive within 25 minutes?', Icon: Clock3 },
  { title: 'Vegetarian nearby', text: 'Show vegetarian food nearby', Icon: Leaf },
];
async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal, cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error?.message ?? 'Try again in a moment.'), { status: response.status });
  return data as T;
}

const tool = <T,>(name: ToolName, args: unknown = {}, signal?: AbortSignal) => api<T>('tools/' + name, args, signal);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Try again in a moment.';

function DishRow({ dish, locked, onAdd, quantity = 0, onQuantity, vegetarian, restaurant, options, pending }: {
  dish: Dish; locked: boolean; onAdd: (id: string) => void; quantity?: number; onQuantity?: (id: string, quantity: number) => void; vegetarian?: boolean; restaurant?: string; options?: React.ReactNode; pending?: boolean;
}) {
  return <article className="dish-row">
    <div className="dish-info">
      <div className="dish-meta"><span className={'diet-dot ' + dish.diet} />{dish.jain_friendly ? 'Jain-friendly' : dishDiets[dish.diet]}<span>·</span>{dish.eta_minutes} min{restaurant && dish.distance_km != null && <><span>·</span>{dish.distance_km} km</>}<span>·</span>Spice {dish.spice_level}/5</div>
      <h3>{dish.name}</h3>{restaurant && <p className="dish-restaurant">{restaurant}</p>}{options}
      <small>{dish.allergens === null ? 'Allergen data unavailable' : dish.allergens.length ? 'Contains ' + dish.allergens.join(', ').replaceAll('_', ' ') : 'No listed allergens'}</small>
    </div>
    <div className="dish-action"><FoodPhoto photo={dishPhoto(dish.name, vegetarian, dish.diet, dish.restaurant_id)} className="dish-thumb" /><strong>{money.format(dish.price)}</strong>{quantity > 0 && onQuantity ? <div className="quantity" aria-busy={pending}><button aria-label={'Decrease ' + dish.name} disabled={locked} onClick={() => onQuantity(dish.id, quantity - 1)}><Minus size={14} /></button><b key={quantity} className="changing-value">{quantity}</b><button aria-label={'Increase ' + dish.name} disabled={locked || quantity >= 20} onClick={() => onQuantity(dish.id, quantity + 1)}><Plus size={14} /></button></div> : <button className="small-button" disabled={locked} onClick={() => onAdd(dish.id)} aria-label={'Add ' + dish.name}>{pending ? <><LoaderCircle size={15} className="spinner" /> Adding</> : <><Plus size={15} /> Add</>}</button>}</div>
  </article>;
}

const menuGroups = ['All dishes', 'Veg', 'Jain-friendly', 'Egg', 'Non-veg'];
function dishGroup(dish: Dish, group: string) {
  return group === 'All dishes' || (group === 'Jain-friendly' ? dish.jain_friendly : dishDiets[dish.diet] === group);
}
const variantSuffix = / \((Regular|Large|Special|Combo)\)$/i;

function menuFamilies(dishes: Dish[]) {
  const families = new Map<string, Dish[]>();
  for (const dish of dishes) {
    const base = dish.name.replace(variantSuffix, '');
    const key = JSON.stringify([base, dish.diet, dish.jain_friendly, dish.allergens?.slice().sort() ?? null, dish.spice_level]);
    const prior = families.get(key) ?? [];
    if (prior.some(item => item.name === dish.name)) families.set(dish.id, [dish]);
    else families.set(key, [...prior, dish]);
  }
  return [...families.values()];
}

function locationView() {
  const hash = window.location.hash.slice(1);
  if (/^order-[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(hash)
    || /^review-[A-Za-z0-9_-]{43}$/.test(hash)) return { panel: 'orders', menuId: null, orderLink: hash } as const;
  if (hash === 'genie' || hash === 'orders') return { panel: hash, menuId: null } as const;
  return { panel: 'browse', menuId: /^menu-R\d{3}$/.test(hash) ? hash.slice(5) : null } as const;
}

export default function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [welcome, setWelcome] = useState(false);
  const [guestLocation, setGuestLocation] = useState<SavedAddressInput>();
  const [locationAction, setLocationAction] = useState<'locate' | 'manual'>();
  const [needsAuthForDraft, setNeedsAuthForDraft] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileHistory, setMobileHistory] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [older, setOlder] = useState<string | null>(null);
  const [retryTurn, setRetryTurn] = useState<Retry | null>(null);
  const historyModal = useRef<HTMLDialogElement>(null);
  const prependFrom = useRef<number | null>(null);
  const [panel, setPanel] = useState<Panel>('browse');
  const [dialog, setDialog] = useState<'auth' | 'profile' | 'assistants' | 'location' | 'vegetarian' | 'cart' | 'filters' | 'cancel' | null>(null);
  const [locationVersion, setLocationVersion] = useState(0);
  const [dialogView, setDialogView] = useState(dialog);
  const [registering, setRegistering] = useState(false);
  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [orderLink, setOrderLink] = useState<string>();
  const [linkedReview, setLinkedReview] = useState<Preview | null>(null);
  const [linkedAck, setLinkedAck] = useState(false);
  const [ack, setAck] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingDish, setPendingDish] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [filterDiet, setFilterDiet] = useState('');
  const [price, setPrice] = useState('');
  const [sort, setSort] = useState('recommended');
  const [openOnly, setOpenOnly] = useState(false);
  const [fast, setFast] = useState(false);
  const [topRated, setTopRated] = useState(false);
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [geocoding, setGeocoding] = useState<Geocoder>(null);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuQuery, setMenuQuery] = useState('');
  const [variants, setVariants] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<{ restaurant: Restaurant; dishes: Dish[] } | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [orders, setOrders] = useState<Listed[]>([]);
  const [moreOrders, setMoreOrders] = useState(false);
  const [category, setCategory] = useState('All dishes');
  const chatBody = useRef<HTMLDivElement>(null);
  const chatScroll = useRef(0);
  const dock = useRef<HTMLDivElement>(null);
  const followingChat = useRef(true);
  const panelTransition = useRef<ViewTransition | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLElement>(null);
  const chatInput = useRef<HTMLTextAreaElement>(null);
  const cartVersion = useRef(0);
  const mutation = useRef(false);
  const actionPending = useRef(false);
  const dialogGeneration = useRef(0);
  const chatRequest = useRef(false);
  const browseScroll = useRef(0);
  const menuScroll = useRef(0);
  const restoreScroll = useRef(false);
  const returnMenu = useRef<string | null>(null);
  const guestDraft = useRef('');

  const replaceCart = useCallback((value: Cart | null) => {
    cartVersion.current++;
    setCart(value);
  }, []);
  const refreshCart = useCallback(async () => {
    const version = ++cartVersion.current;
    const next = await tool<Cart>('view_cart');
    if (version !== cartVersion.current) return;
    replaceCart(next);
    setPreview(current => {
      if (!current) return null;
      const fingerprint = (value: Cart) => JSON.stringify([
        value.address, value.city, value.total, value.problems, value.items.map(item => [item.id, item.quantity, item.line_total]),
      ]);
      return fingerprint(current) === fingerprint(next) ? current : null;
    });
    return next;
  }, [replaceCart]);
  const listThreads = useCallback((q: string, offset: number, signal?: AbortSignal) =>
    api<ThreadPage>(`conversations?q=${encodeURIComponent(q)}&offset=${offset}`, undefined, signal), []);
  const memory = useCallback((body?: { action: 'clear' } | { action: 'toggle'; enabled: boolean }, signal?: AbortSignal) =>
    api<Awaited<ReturnType<typeof import('@/lib/food-memory').foodMemory>>>('food-memory', body, signal), []);
  const assistants = useCallback((signal?: AbortSignal) => api<AssistantSettings>('assistants', undefined, signal), []);
  const changeAssistant = useCallback((action: TokenAction) => api<{ token?: string }>('assistants', action), []);

  function dismissWelcome() {
    setWelcome(false);
    try { localStorage.setItem(welcomeKey, 'yes'); } catch { /* Storage is optional. */ }
  }

  const loadSession = useCallback(async (firstLoad = false) => {
    try {
      const result = await api<{ profile: Profile; geocoding: typeof geocoding }>('profile');
      setProfile(result.profile); setGeocoding(result.geocoding);
      const key = threadStorageKey(result.profile.id);
      try {
        const saved = localStorage.getItem(key);
        const first = saved === 'new' ? null : saved || (await listThreads('', 0)).conversations[0]?.id;
        if (first) {
          const thread = await api<StoredThread>('conversations/' + first).catch(async () => {
            localStorage.removeItem(key);
            const alternative = (await listThreads('', 0)).conversations[0]?.id;
            return alternative ? api<StoredThread>('conversations/' + alternative) : null;
          });
          if (thread) { setThreadId(thread.conversation.id); setMessages(restoredMessages(thread)); setOlder(thread.before); }
        }
      } catch { /* History can be reopened independently from an authenticated session. */ }
      await refreshCart();
      return result.profile;
    } catch (error) {
      if (firstLoad && error instanceof Error && 'status' in error && error.status === 401) {
        try { setWelcome(!localStorage.getItem(welcomeKey)); } catch { setWelcome(true); }
        void api<{ geocoding: Geocoder }>('guest/config').then(result => setGeocoding(result.geocoding)).catch(() => {});
      }
    }
    finally { setLoading(false); }
  }, [listThreads, refreshCart]);

  function setActiveThread(id: string | null) {
    setThreadId(id);
    if (profile) { try { localStorage.setItem(threadStorageKey(profile.id), id ?? 'new'); } catch { /* Storage is optional. */ } }
  }

  function toggleHistory() {
    if (!historyOpen) setMobileHistory(window.matchMedia('(max-width: 760px)').matches);
    setHistoryOpen(open => !open);
  }

  function clearThread(closeHistory = true) {
    if (chatRequest.current || historyLoading) return;
    followingChat.current = true;
    setActiveThread(null); setMessages([]); setOlder(null); setMessage(''); setFailure('');
    setRetryTurn(null); setPreview(null); setAck(false);
    if (closeHistory) {
      setHistoryOpen(false);
      requestAnimationFrame(() => chatInput.current?.focus());
    }
  }

  async function openThread(id: string, before?: string) {
    if (chatRequest.current || historyLoading) return;
    setHistoryLoading(true); setFailure('');
    try {
      const thread = await api<StoredThread>(`conversations/${id}${before ? '?before=' + encodeURIComponent(before) : ''}`);
      if (before) {
        prependFrom.current = chatBody.current?.scrollHeight ?? null;
        followingChat.current = false;
        setMessages(messages => [...restoredMessages(thread), ...messages]);
      } else {
        followingChat.current = true;
        setActiveThread(id); setMessages(restoredMessages(thread)); setMessage(''); setRetryTurn(null);
        setPreview(null); setAck(false); if (mobileHistory) setHistoryOpen(false);
      }
      setOlder(thread.before);
    } catch (error) { setFailure(errorMessage(error)); }
    finally { setHistoryLoading(false); }
  }

  async function changeThread(id: string, action: { op: 'rename'; title: string } | { op: 'delete' }) {
    await api('conversations/' + id, action);
    if (action.op === 'delete' && id === threadId) clearThread(false);
    setHistoryRevision(value => value + 1);
  }

  useEffect(() => {
    const node = historyModal.current;
    if (mobileHistory && historyOpen && node && !node.open) node.showModal();
    if (!historyOpen && node?.open) node.close();
  }, [historyOpen, mobileHistory, panel]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const parsed = savedAddressInput.safeParse(JSON.parse(sessionStorage.getItem(guestLocationKey) ?? 'null'));
        if (parsed.success) setGuestLocation(parsed.data);
        const draft = sessionStorage.getItem(draftKey)?.slice(0, 1200);
        if (draft) { setMessage(draft); guestDraft.current = draft; }
      } catch { /* Storage is optional. */ }
      void loadSession(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSession]);
  useEffect(() => {
    const node = modal.current;
    if (dialog && node && !node.open) node.showModal();
    if (!dialog && node?.open) node.close();
  }, [dialog]);
  const hasChatMessages = messages.length > 0;
  useEffect(() => {
    const scroll = chatBody.current;
    const thread = scroll?.querySelector('.messages');
    if (panel !== 'genie' || !scroll || !thread) return;
    const observer = new ResizeObserver(() => {
      if (followingChat.current) scroll.scrollTop = scroll.scrollHeight;
    });
    observer.observe(thread);
    return () => observer.disconnect();
  }, [panel, hasChatMessages]);

  useLayoutEffect(() => {
    if (chatBody.current && prependFrom.current !== null) {
      chatBody.current.scrollTop += chatBody.current.scrollHeight - prependFrom.current;
      prependFrom.current = null;
    } else if (chatBody.current && followingChat.current) chatBody.current.scrollTop = chatBody.current.scrollHeight;
  }, [messages, panel]);
  useLayoutEffect(() => {
    if (chatBody.current && !followingChat.current) chatBody.current.scrollTop = chatScroll.current;
  }, [panel]);
  useLayoutEffect(() => {
    const node = dock.current;
    if (!node) return;
    const parent = node.closest<HTMLElement>('.shell');
    const resize = () => {
      parent?.style.setProperty('--dock-height', `${node.offsetHeight}px`);
      if (chatBody.current && followingChat.current) chatBody.current.scrollTop = chatBody.current.scrollHeight;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => { observer.disconnect(); parent?.style.removeProperty('--dock-height'); };
  }, [panel]);
  const location = profile?.address ? profile : !profile && guestLocation ? {
    city: guestLocation.city, address: guestLocation.street, lat: guestLocation.lat ?? null, lng: guestLocation.lng ?? null,
  } : null;
  const canBrowse = !!location;
  useEffect(() => {
    if (profile ? !profile.address : !guestLocation) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setCatalogLoading(true); setCatalogError('');
      const filters = {
        ...(query.trim() && { term: query.trim() }), ...(cuisine && { cuisine }), ...(filterDiet && { diet: filterDiet }),
        ...(price && { max_price: Number(price) }), ...(fast && { max_eta: 30 }), ...(topRated && { min_rating: 4 }), sort, open_only: openOnly, limit: 25,
      };
      type Results = { restaurants: Restaurant[]; discovery: Discovery };
      const results = guestLocation && !profile
        ? api<Results>('guest/search', { location: { city: guestLocation.city, lat: guestLocation.lat ?? null, lng: guestLocation.lng ?? null }, filters }, controller.signal)
        : tool<Results>('search_restaurants', filters, controller.signal);
      void results.then(result => { if (!controller.signal.aborted) { setRestaurants(result.restaurants); setDiscovery(result.discovery); } })
        .catch(error => { if (!controller.signal.aborted) setCatalogError(errorMessage(error)); })
        .finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [profile, guestLocation, query, cuisine, filterDiet, price, sort, openOnly, fast, topRated]);
  useEffect(() => {
    if (!profile) return;
    const onFocus = () => { void refreshCart().catch(() => undefined); };
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') onFocus(); }, 20_000);
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [profile, refreshCart]);

  useEffect(() => {
    function readLocation() {
      const view = locationView();
      restoreScroll.current = true;
      setPanel(view.panel);
      setMenuId(view.menuId);
      setOrderLink(view.orderLink);
    }
    const frame = requestAnimationFrame(readLocation);
    window.addEventListener('popstate', readLocation);
    const viewport = window.visualViewport;
    const resize = () => {
      const root = document.documentElement;
      root.style.setProperty('--visual-height', `${viewport?.height ?? window.innerHeight}px`);
      root.style.setProperty('--keyboard-inset', `${viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0}px`);
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', readLocation);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      document.documentElement.style.removeProperty('--visual-height');
      document.documentElement.style.removeProperty('--keyboard-inset');
    };
  }, []);

  useEffect(() => {
    if ((profile ? !profile.address : !guestLocation) || !menuId) return;
    const controller = new AbortController();
    const filters = { restaurant_id: menuId, include_unavailable: true, ...(filterDiet && { diet: filterDiet }) };
    type Menu = { restaurant: Restaurant; dishes: Dish[] };
    const results = guestLocation && !profile
      ? api<Menu>('guest/menu', { location: { city: guestLocation.city, lat: guestLocation.lat ?? null, lng: guestLocation.lng ?? null }, filters }, controller.signal)
      : tool<Menu>('get_menu', filters, controller.signal);
    void results.then(result => { if (!controller.signal.aborted) setMenu(result); })
      .catch(error => { if (!controller.signal.aborted) setFailure(errorMessage(error)); });
    return () => controller.abort();
  }, [profile, guestLocation, menuId, filterDiet]);

  useLayoutEffect(() => {
    if (panel === 'genie' || (menuId && menu?.restaurant.id !== menuId)) return;
    if (restoreScroll.current) {
      restoreScroll.current = false;
      if (content.current) content.current.scrollTop = panel === 'orders' ? 0 : menuId ? menuScroll.current : browseScroll.current;
    }
  }, [panel, menu, menuId, catalogLoading]);

  useEffect(() => {
    if (!profile || panel !== 'orders') return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      const history = await api<{ orders: Listed[]; hasMore: boolean }>('orders', undefined, signal);
      if (signal.aborted) return;
      setOrders(history.orders); setMoreOrders(history.hasMore);
      if (orderLink?.startsWith('review-')) {
        const review = await api<Preview>('checkout/review', { confirmation_id: orderLink.slice(7) }, signal);
        if (!signal.aborted) setLinkedReview(review);
        return;
      }
      const id = orderLink?.slice(6) ?? history.orders[0]?.id;
      if (id) {
        const tracked = await api<Order>('order-status/' + id, undefined, signal);
        if (!signal.aborted) setOrder(tracked);
      }
    })().catch(error => { if (!signal.aborted) setFailure(errorMessage(error)); });
    return () => controller.abort();
  }, [profile, panel, orderLink]);

  const trackedId = panel === 'orders' && !orderLink?.startsWith('review-') ? order?.order_id : undefined;
  const trackedStatus = order?.status;
  useEffect(() => {
    if (!profile || !trackedId || trackedStatus === 'CANCELLED' || trackedStatus === 'DELIVERED') return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void api<Order>('order-status/' + trackedId, undefined, controller.signal)
        .then(latest => { if (!controller.signal.aborted) setOrder(latest); }).catch(() => undefined);
    }, 12_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [profile, trackedId, trackedStatus]);

  function openDialog(next: typeof dialog) {
    dialogGeneration.current++;
    setDialogError('');
    if (next && welcome) dismissWelcome();
    if (next === 'auth') setRegistering(false);
    if (next === 'location') setLocationVersion(value => value + 1);
    if (next) setDialogView(next);
    setDialog(next);
  }

  async function perform(work: () => Promise<void>, surface: 'dialog' | 'page' = 'dialog') {
    if (actionPending.current) return;
    actionPending.current = true;
    const generation = dialogGeneration.current;
    setSaving(true);
    if (surface === 'dialog') setDialogError('');
    else { setFailure(''); setNotice(''); }
    try { await work(); }
    catch (error) {
      if (surface === 'page') setFailure(errorMessage(error));
      else if (dialogGeneration.current === generation) setDialogError(errorMessage(error));
    } finally {
      actionPending.current = false;
      setSaving(false);
    }
  }

  function move(next: Panel, nextMenu: string | null = null) {
    if (panel === 'browse' && content.current) {
      if (menuId) menuScroll.current = content.current.scrollTop;
      else browseScroll.current = content.current.scrollTop;
    }
    if (next === 'genie' && panel === 'browse') returnMenu.current = menuId;
    const hash = next === 'browse' ? (nextMenu ? `#menu-${nextMenu}` : '') : `#${next}`;
    if (window.location.hash !== hash) window.history.pushState(null, '', window.location.pathname + window.location.search + hash);
    const update = () => {
      restoreScroll.current = true;
      setMenuId(nextMenu);
      setPanel(next);
      setOrderLink(undefined);
      setLinkedReview(null); setLinkedAck(false);
    };
    if (next !== panel && (next === 'genie' || panel === 'genie') && document.startViewTransition
      && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panelTransition.current?.skipTransition();
      const transition = document.startViewTransition(() => flushSync(update));
      panelTransition.current = transition;
      void transition.finished.then(() => { if (panelTransition.current === transition) panelTransition.current = null; });
    } else update();
  }

  function selectPanel(next: Panel) {
    move(next);
    if (next !== 'genie') setFailure('');
    setNotice('');
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await perform(async () => {
      await api('auth/' + (registering ? 'register' : 'login'), data);
      const account = await loadSession();
      setNeedsAuthForDraft(false);
      if (account) dismissWelcome();
      setLocationAction(undefined);
      if (account && guestDraft.current && panel !== 'orders') move('genie');
      openDialog(account && !account.address && panel !== 'orders' ? 'location' : null);
    });
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform(async () => {
      const result = await api<{ profile: Profile }>('profile', {
        name: form.get('name'), diet: form.get('diet'),
        allergens: form.getAll('allergens'), budget: form.get('budget') ? Number(form.get('budget')) : null,
      });
      setProfile(result.profile); setMenu(null); setPreview(null); await refreshCart();
      openDialog(null); setNotice('Delivery preferences saved.');
    });
  }

  const loadAddresses = useCallback(async (signal: AbortSignal) =>
    (await api<{ addresses: SavedAddress[] }>('addresses', undefined, signal)).addresses, []);

  async function mutateAddress(action: AddressAction) {
    const result = await api<{ profile: Profile; addresses: SavedAddress[] }>('addresses', action);
    const previous = profile;
    const next = result.profile;
    const switched = previous && (previous.activeAddressId !== next.activeAddressId || previous.city !== next.city
      || previous.address !== next.address || previous.lat !== next.lat || previous.lng !== next.lng);
    if (switched) {
      setCatalogLoading(true); setDiscovery(null); setProfile(next); setMenu(null); setPreview(null); setAck(false);
      openDialog(null); selectPanel(guestDraft.current && panel === 'genie' ? 'genie' : 'browse');
      try {
        const updated = await refreshCart();
        if (updated?.problems.length) setNotice('Your cart was kept. Open it to review delivery for this address.');
      } catch { setFailure('Address saved. Open the cart to check delivery again.'); }
    }
    return result.addresses;
  }

  function showMenu(id: string) {
    if (!canBrowse) { showLocation(); return; }
    if (menu?.restaurant.id !== id) {
      setCategory('All dishes'); setMenuQuery(''); setVariants({}); menuScroll.current = 0;
    }
    move('browse', id);
  }

  async function changeItem(id: string, quantity?: number, rules?: Rules) {
    if (!profile) { openDialog('auth'); return; }
    if (mutation.current) return;
    mutation.current = true;
    setPendingDish(id);
    await perform(async () => {
      replaceCart(await tool('add_to_cart', { ...rules, dish_id: id, ...(quantity !== undefined && { operation: 'set', quantity }) }));
      setPreview(null); setAck(false);
      if (quantity === undefined) setNotice('Added to your cart.');
    }, dialog === 'cart' ? 'dialog' : 'page').finally(() => { mutation.current = false; setPendingDish(null); });
  }

  async function startPreview() {
    await perform(async () => {
      if (!profile?.address) { openDialog('location'); return; }
      setPreview(await tool<Preview>('preview_order'));
      setAck(false);
      if (window.matchMedia('(max-width: 1050px)').matches) openDialog('cart');
    });
  }

  async function placeCheckout() {
    if (!preview) return;
    if (!profile?.address) { openDialog('location'); return; }
    if (panel === 'genie') { await sendChat('Confirm my order.', undefined, true); return; }
    await perform(async () => {
      const placed = await api<Order>('checkout', { confirmation_id: preview.confirmation_id, high_value_acknowledged: ack });
      setOrder(placed); setPreview(null); setAck(false);
      replaceCart(null); openDialog(null); move('orders');
      await refreshCart();
      setOrders((await api<{ orders: Listed[] }>('orders')).orders);
    });
  }

  async function placeLinkedReview() {
    if (!linkedReview) return;
    await perform(async () => {
      const placed = await api<Order>('checkout', { confirmation_id: linkedReview.confirmation_id, high_value_acknowledged: linkedAck });
      setOrder(placed);
      setLinkedReview(null); setLinkedAck(false);
      replaceCart(null);
      const hash = 'order-' + placed.order_id;
      window.history.replaceState(null, '', '#' + hash);
      setOrderLink(hash);
      await refreshCart();
    }, 'page');
  }

  async function sendChat(value: string, retry?: Retry, openOrdersAfterPlace = false) {
    const text = value.trim();
    if (!text || chatRequest.current || busy || saving || historyLoading) return;
    if (!profile) {
      guestDraft.current = text;
      setMessage(text);
      try { sessionStorage.setItem(draftKey, text); } catch { /* Storage is optional. */ }
      if (guestLocation) {
        setNeedsAuthForDraft(true);
        openDialog('auth');
      } else {
        selectPanel('browse');
        showLocation('manual');
      }
      return;
    }
    if (guestDraft.current && !profile.address) { showLocation('manual'); return; }
    guestDraft.current = '';
    try { sessionStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
    chatRequest.current = true;
    followingChat.current = true;
    move('genie'); setMessage(''); setFailure(''); setNotice(''); setDialogError(''); setBusy(true);
    if (/^new chat[.! ]*$/i.test(text)) {
      chatRequest.current = false; setBusy(false); clearThread(); return;
    }
    const turn = retry ?? { requestId: crypto.randomUUID(), conversationId: threadId, text };
    setRetryTurn(null);
    const assistant: Message = { role: 'assistant', text: '', traces: [] };
    setMessages(history => retry ? [...history.slice(0, -1), assistant]
      : [...history, { role: 'user', text }, assistant]);
    const append = (update: (last: Message) => Message) => {
      setMessages(history => [...history.slice(0, -1), update(history[history.length - 1])]);
    };
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let queued = '';
    let immediate = false;
    let animation = 0;
    function drain() {
      animation = 0;
      const cutoff = immediate ? queued.length : (queued.match(/^(?:\s*\S+\s*){1,8}/u)?.[0].length ?? queued.length);
      const fragment = queued.slice(0, cutoff);
      queued = queued.slice(cutoff);
      if (fragment) append(last => ({ ...last, text: last.text + fragment }));
      if (queued) animation = requestAnimationFrame(drain);
      else immediate = false;
    }
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, requestId: turn.requestId, conversationId: turn.conversationId ?? undefined,
          confirmation_id: retry ? undefined : preview?.confirmation_id, high_value_acknowledged: !retry && ack && !!preview }),
      });
      if (!response.ok || !response.body) throw new Error('Chat is unavailable. Try again.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      let sawDone = false;
      let sawError = false;
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buffer += chunk;
        let boundary: number;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (!frame.startsWith('data: ')) continue;
          const event = JSON.parse(frame.slice(6)) as ToolEvent;
          if (event.type === 'conversation') {
            setActiveThread(event.conversation.id);
            turn.conversationId = event.conversation.id;
          }
          if (event.type === 'text') {
            queued += event.text;
            immediate ||= !!event.live || reduceMotion || document.hidden;
            if (!animation) animation = requestAnimationFrame(drain);
          }
          if (event.type === 'error') { sawError = true; setFailure(event.message); }
          if (event.type === 'done') sawDone = true;
          if (event.type !== 'tool') continue;
          const trace = event.trace;
          append(last => ({ ...last, traces: [...(last.traces ?? []), trace] }));
          if (trace.stage !== 'result' || !trace.result?.ok) continue;
          const data = trace.result.data;
          if (trace.name === 'preview_order') { setPreview(data as Preview); setAck(false); }
          if (trace.name === 'add_to_cart') { replaceCart(data as Cart); setPreview(null); setAck(false); }
          if (trace.name === 'place_order' || trace.name === 'track_order' || trace.name === 'cancel_order') {
            setOrder(data as Order);
            if (trace.name === 'place_order') { setPreview(null); setAck(false); openDialog(null); if (openOrdersAfterPlace) move('orders'); }
          }
        }
      }
      if (!sawDone && !sawError) throw new Error('The reply was interrupted. Review your cart before retrying.');
      await refreshCart();
    } catch (error) { setFailure(errorMessage(error)); setRetryTurn(turn); }
    finally {
      if (animation) cancelAnimationFrame(animation);
      if (queued) { immediate = true; drain(); }
      chatRequest.current = false; setBusy(false); setHistoryRevision(value => value + 1); }
  }

  const count = cart?.items.reduce((total, item) => total + item.quantity, 0) ?? 0;
  const locked = busy || saving || historyLoading;
  const green = profile?.vegMode !== undefined && profile.vegMode !== 'off';
  const vegetarianImagery = green || profile?.diet === 'veg' || profile?.diet === 'jain';
  const usedRestaurantPhotos = new Set<string>();
  function restaurantPhoto(restaurant: Restaurant, track = false) {
    return restaurantArtwork(restaurant.id, restaurant.cuisine, restaurant.dishes ?? [], vegetarianImagery,
      track && !!query.trim(), track ? usedRestaurantPhotos : undefined);
  }
  const controls = (dish: Dish, unavailable = false, rules?: Rules) => ({
    locked: locked || unavailable, vegetarian: green, pending: pendingDish === dish.id,
    quantity: cart?.items.find(item => item.id === dish.id)?.quantity,
    onAdd: (id: string) => void changeItem(id, undefined, rules),
    onQuantity: (id: string, quantity: number) => void changeItem(id, quantity, rules),
  });
  const nav = (value: Panel) => ({ className: panel === value ? 'active' : '', 'aria-current': panel === value ? 'page' as const : undefined, onClick: () => selectPanel(value) });
  const availability = (restaurant: Restaurant) => restaurant.open ? 'Open now'
    : restaurant.next_open_ist ? 'Closed · Opens ' + nextOpening(restaurant.next_open_ist) : 'Unavailable';
  function showLocation(action?: 'locate' | 'manual') {
    setLocationAction(action);
    openDialog('location');
  }
  async function selectGuestLocation(input: SavedAddressInput) {
    setGuestLocation(input);
    setCatalogLoading(true); setDiscovery(null); setRestaurants([]); setMenu(null);
    try { sessionStorage.setItem(guestLocationKey, JSON.stringify(input)); } catch { /* Storage is optional. */ }
    if (guestDraft.current) {
      setNeedsAuthForDraft(true);
      openDialog('auth');
    } else openDialog(null);
  }
  function resetFilters() {
    setQuery(''); setCuisine(''); setPrice(''); setFilterDiet(''); setFast(false); setTopRated(false); setOpenOnly(false); setSort('recommended');
  }


  return <div className="shell" data-theme={green ? 'green' : 'red'}>
    <header className="topbar">
      <button className="brand" onClick={() => selectPanel('browse')} aria-label="Twiggy home"><span className="brand-mark"><Mark /></span><span>twiggy<span className="brand-dot">.</span></span></button>
      <button className="delivery" aria-label={location?.address ? `Deliver to ${location.city}, ${location.address}` : 'Set delivery location'} onClick={() => showLocation()}><MapPin size={19} /><span><small>Deliver to</small><strong>{location?.address.split(',')[0] || profile?.city || 'Set location'}</strong></span><ChevronDown size={14} /></button>
      <nav aria-label="Main navigation">
        <button {...nav('browse')}><Compass size={17} /> Discover</button>
        <button {...nav('genie')}><CookingPot size={17} /> Genie</button>
        <button {...nav('orders')}><ListOrdered size={17} /> Orders</button>
      </nav>
      <div className="header-actions">
        <button className="veg-toggle" aria-label="Vegetarian mode" aria-pressed={green} onClick={() => openDialog(profile ? 'vegetarian' : 'auth')}><Leaf size={17} /><span>Veg mode</span></button>
        <button className="header-cart" aria-label="Open cart" onClick={() => openDialog('cart')}><ShoppingBag size={19} /><span>{count || 'Cart'}</span></button>
        <button className="account" onClick={() => openDialog(profile ? 'profile' : 'auth')} aria-label={profile ? 'Account preferences' : 'Sign in'}>{profile ? <span className="avatar">{profile.name.slice(0, 1).toUpperCase()}</span> : <span className="signin-label">{loading ? 'Loading…' : 'Sign in'}</span>}</button>
      </div>
    </header>
    <div className={'workspace' + (count ? ' has-cart' : '')}>
      <main ref={content} className={'main ' + panel} onScroll={() => {
        if (panel === 'browse' && content.current && !restoreScroll.current) {
          if (menuId) menuScroll.current = content.current.scrollTop;
          else browseScroll.current = content.current.scrollTop;
        }
      }}>
        {panel === 'genie' && <div className={`genie-layout ${historyOpen && !mobileHistory ? 'history-visible' : ''} ${profile ? 'has-cart-rail' : ''}`}>
          {profile && historyOpen && !mobileHistory && <aside className="genie-history" aria-label="Conversation history">
            <ConversationHistory active={threadId} disabled={locked} revision={historyRevision} close={() => setHistoryOpen(false)}
              create={() => clearThread()} select={id => void openThread(id)} list={listThreads} change={changeThread} />
          </aside>}
          {profile && mobileHistory && <dialog ref={historyModal} className="modal mobile-history" aria-label="Conversation history"
            onClose={() => setHistoryOpen(false)}>
            {historyOpen && <ConversationHistory active={threadId} disabled={locked} revision={historyRevision} close={() => setHistoryOpen(false)}
              create={() => clearThread()} select={id => void openThread(id)} list={listThreads} change={changeThread} />}
          </dialog>}
          <div className="genie-thread">
          <header className="genie-header">
            <div className="genie-header-actions">
              <button className="genie-nav genie-minimize" aria-label="Back to discovery" onClick={() => { setHistoryOpen(false); move('browse', returnMenu.current); }}><ArrowLeft size={18} /><span>Back to discovery</span></button>
              {profile && <button className="genie-nav history-toggle" aria-label="Conversation history" aria-expanded={historyOpen} onClick={toggleHistory}><PanelLeft size={19} /></button>}
            </div>
            <div className="genie-identity"><span className="composer-mark"><Mark /></span><h1>Genie</h1></div>
            <button className="genie-nav" disabled={locked || !messages.length} onClick={() => clearThread()}><Plus size={17} /> New chat</button>
          </header>
          <div ref={chatBody} className="chat-body" onScroll={event => {
            const node = event.currentTarget;
            chatScroll.current = node.scrollTop;
            followingChat.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
          }}>
            {!messages.length && <section className="welcome">
              <span className="brand-mark"><Mark /></span>
              <h2>What sounds good today?</h2>
              <p>Tell Genie what you’re craving, how soon you want it, or what you want to spend.</p>
              <div className="prompt-grid">{prompts.map(({ title, text, Icon }) => <button key={title} onClick={() => void sendChat(text)}><Icon size={17} /><strong>{title}</strong></button>)}</div>
            </section>}
            {!!messages.length && <div className="messages">
              {older && threadId && <button className="secondary load-older" disabled={locked} onClick={() => void openThread(threadId, older)}>Load earlier messages</button>}
              {messages.map((item, index) => <div className={'message ' + item.role} key={item.id ?? index}>
              {item.role === 'assistant' && <span className="assistant-icon"><Mark /></span>}
              <div className="bubble">
                {busy && index === messages.length - 1 && item.role === 'assistant' && !item.text && !item.traces?.length
                  && <p className="thinking" role="status"><LoaderCircle size={14} className="spinner" /> Preparing a reply</p>}
                {item.text && <p>{item.text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part)}</p>}
                {item.historical && item.traces?.some(trace => trace.stage === 'result' && trace.result?.ok && (trace.name === 'search_restaurants' || trace.name === 'get_menu'))
                  && <small className="field-note">Past results. Open a menu for current prices and availability.</small>}
                {item.traces?.filter(trace => trace.stage === 'result' && trace.result?.ok).flatMap(trace => {
                  const data = trace.result?.data;
                  if (trace.name === 'search_restaurants') {
                    const { restaurants: matches, applied_rules: rules } = data as { restaurants: Restaurant[]; applied_rules?: Rules };
                    return matches.slice(0, 3).map(restaurant => <div key={restaurant.id} className="suggestions"><button onClick={() => void showMenu(restaurant.id)}><strong>{restaurant.name}</strong><span>{restaurant.open ? `${restaurant.cuisine} · ${restaurant.rating} ★` : availability(restaurant)}</span><ChevronRight size={16} /></button>{restaurant.dishes?.slice(0, 1).map(dish => <DishRow key={dish.id} dish={dish} restaurant={restaurant.name} {...controls(dish, !!item.historical || !restaurant.open, rules)} />)}</div>);
                  }
                  if (trace.name === 'get_menu') {
                    const result = data as { dishes: Dish[]; restaurant: Restaurant; applied_rules?: Rules };
                    return result.dishes.slice(0, 3).map(dish => <DishRow key={dish.id} dish={dish} restaurant={result.restaurant.name} {...controls(dish, !!item.historical || !result.restaurant.open, result.applied_rules)} />);
                  }
                  return [];
                }).map((element, index) => <div key={index}>{element}</div>)}
                {!item.historical && lastSearchReason(item.traces) === 'pure_vegetarian' && (
                    profile?.vegMode === 'restaurants'
                      ? <button className="genie-inline-action" disabled={locked} onClick={() => openDialog('vegetarian')}><Leaf size={16} /> Change vegetarian mode</button>
                      : <button className="genie-inline-action" disabled={locked} onClick={() => void sendChat('Show vegetarian dishes from mixed-menu restaurants')}><Leaf size={16} /> Search mixed-menu restaurants</button>
                  )}
                {!item.historical && preview && item.traces?.some(trace => trace.name === 'preview_order' && trace.result?.data === preview)
                  && <button className="genie-inline-action" disabled={locked} onClick={() => openDialog('cart')}><ShoppingBag size={16} /> Review order · {money.format(preview.total)}</button>}
                {[...new Set(item.traces?.flatMap(trace => {
                  if (trace.stage !== 'result' || !trace.result?.ok || !['place_order', 'track_order', 'cancel_order'].includes(trace.name)) return [];
                  return (trace.result.data as { order_id?: string } | undefined)?.order_id ?? [];
                }))].filter(id => !messages.slice(index + 1).some(later => later.traces?.some(trace => trace.result?.ok &&
                  (trace.result.data as { order_id?: string } | undefined)?.order_id === id)))
                  .map(id => <ConversationTracking key={id} id={id} />)}
                {item.traces?.find(trace => trace.name === 'order_history' && trace.result?.ok)?.result?.data != null && <div className="chat-history-results">
                  {(item.traces.find(trace => trace.name === 'order_history' && trace.result?.ok)?.result?.data as HistoryOrder[]).map(order => <div key={order.id} className="chat-history-order">
                    <span><strong>{[...new Set(order.items.flatMap(line => line.restaurant_name ?? []))].join(' · ') || 'Order ' + order.id.slice(0, 8)}</strong>
                      <small>{indiaTimestamp(order.placedAt)} · {order.status.toLowerCase().replaceAll('_', ' ')}</small>
                      <small>{order.items.map(line => line.quantity + ' × ' + line.name).join(', ')}</small></span><strong>{money.format(order.total)}</strong>
                  </div>)}
                  <button className="text-button" onClick={() => selectPanel('orders')}>View account orders</button>
                </div>}
                {item.role === 'assistant' && (item.text || !!item.traces?.length) && <div className="assistant-footer">
                  {item.text && (!busy || index !== messages.length - 1) && <ReadReply text={item.text} />}
                  {!!item.traces?.length && <GenieActivity traces={item.traces} running={busy && index === messages.length - 1} />}
                </div>}
              </div>
            </div>)}</div>}
          </div>
          </div>
          {profile && <aside className="genie-cart-rail" aria-label="Live cart">
            <h2>Your cart</h2>
            {cart?.items.length ? <>
              <ul>{cart.items.map(item => <li key={item.id}><span>{item.quantity} × {item.name}</span><strong>{money.format(item.line_total)}</strong></li>)}</ul>
              <p className="rail-total"><span>Total</span><strong>{money.format(cart.total)}</strong></p>
              <button className="secondary" onClick={() => openDialog('cart')}>Open live cart</button>
            </> : <p className="field-note">Your cart is empty.</p>}
          </aside>}
        </div>}
        {panel === 'browse' && <section className="page-body discovery-page">
          {menuId && menu?.restaurant.id !== menuId ? <p className="empty-line">Loading menu…</p> : menuId && menu ? <>
            <button className="text-button back" onClick={() => move('browse')}><ArrowLeft size={16} /> Back to discover</button>
            <div className="menu-heading">
              <div><p className="menu-cuisine">{menu.restaurant.cuisine}</p><h1>{menu.restaurant.name}</h1>
                <p className="subtitle"><Star size={15} fill="currentColor" /> {menu.restaurant.rating.toFixed(1)} <span>·</span> {menu.restaurant.distance_km} km straight-line</p>
                <p className="menu-eta">{menu.restaurant.open && menu.restaurant.eta_minutes !== null ? `From ${menu.restaurant.eta_minutes} min estimated` : availability(menu.restaurant)}
                  {menu.dishes.length > 0 && ` · dishes from ${money.format(Math.min(...menu.dishes.map(dish => dish.price)))}`}</p>
                {menu.restaurant.pure_veg && <p className="availability">Pure vegetarian menu</p>}
              </div>
              <FoodPhoto photo={restaurantPhoto({ ...menu.restaurant, dishes: menu.dishes })} className="menu-photo" sizes="(max-width: 700px) 35vw, 290px" />
            </div>
            <div className="menu-navigation">
              <label className="search"><Search size={17} /><input aria-label="Search this menu" placeholder="Search this menu" value={menuQuery} onChange={event => setMenuQuery(event.target.value)} /></label>
              <div className="menu-tabs" aria-label="Menu categories">{menuGroups.filter(tab => menu.dishes.some(dish => dishGroup(dish, tab))).map(tab => <button aria-pressed={tab === category} className={tab === category ? 'selected' : ''} onClick={() => setCategory(tab)} key={tab}>{tab}</button>)}</div>
            </div>
            <div className="menu-list">{menuFamilies(menu.dishes.filter(dish => dishGroup(dish, category) && menuQuery.toLowerCase().trim().split(/\s+/).every(word => dish.name.toLowerCase().includes(word)))).map(family => {
              const key = family[0].id;
              const selected = family.find(dish => dish.id === variants[key]) ?? family[0];
              return <DishRow key={key} dish={selected} {...controls(selected, !menu.restaurant.open || !menu.restaurant.serviceable)}
                options={family.length > 1 ? <label className="dish-variants"><select aria-label={`Options for ${selected.name.replace(variantSuffix, '')}`} value={selected.id} onChange={event => setVariants(previous => ({ ...previous, [key]: event.target.value }))}>
                  {family.map(dish => <option key={dish.id} value={dish.id}>{dish.name.match(variantSuffix)?.[1] ?? 'Standard'} · {money.format(dish.price)}</option>)}
                </select></label> : undefined} />;
            })}</div>
            {menuQuery.trim() && !menu.dishes.some(dish => dishGroup(dish, category) && menuQuery.toLowerCase().trim().split(/\s+/).every(word => dish.name.toLowerCase().includes(word))) && <p className="empty-line">No dishes match this search.</p>}
            {!menu.dishes.length && <p className="empty-line">{menu.restaurant.serviceable ? 'No menu items match your preferences.' : 'This restaurant is outside your delivery area.'}</p>}
          </> : <>
            <section className="discovery-hero">
              <div className="hero-copy">
                <h1>Good food.<br />Close by.</h1>
                <p>{location ? `Explore menus that deliver in ${location.city}.` : 'Find local menus and dishes that fit what you’re craving.'}</p>
              </div>
              <div className="hero-photo"><Image src={vegetarianImagery ? "/food/veg-biryani.webp" : "/discovery-table.webp"} alt="" fill sizes="(max-width: 640px) 70vw, 55vw" preload /></div>
            </section>
            {!canBrowse && <section className="location-onboarding" aria-labelledby="location-onboarding-title">
              <span className="location-onboarding-icon"><MapPin size={32} aria-hidden="true" /></span>
              <div><h2 id="location-onboarding-title">Good food is closer than you think.</h2>
                <p>Set your delivery location to see nearby restaurants and menus.</p>
                <div className="onboarding-actions">
                  <button className="primary" onClick={() => showLocation('locate')}><LocateFixed size={17} /> Use my current location</button>
                  <button className="secondary" onClick={() => showLocation('manual')}>Enter address manually</button>
                </div>
                <p className="location-cities">Available in {cities.join(', ')}.</p>
              </div>
            </section>}
            {location && <>
              <section className="category-section" aria-labelledby="category-title">
                <div className="section-heading"><h2 id="category-title">Explore by cuisine</h2>{cuisine && <button className="text-button" onClick={() => { setCatalogLoading(true); setCuisine(''); }}>All cuisines</button>}</div>
                <div className="category-row" aria-label="Cuisines">
                  {cuisines.map(value => <button key={value} aria-pressed={cuisine === value} onClick={() => { setCatalogLoading(true); setCuisine(cuisine === value ? '' : value); }}>
                    <FoodPhoto photo={vegetarianImagery && value === 'Seafood' ? undefined : cuisinePhotos[value]} sizes="120px" /><span>{value}</span>
                  </button>)}
                </div>
              </section>
              <div className="browse-heading"><div><h2>{query ? 'Search results' : 'Nearby restaurants'}</h2><p>{location.lat === null || location.lng === null ? `Near ${location.city} city centre · estimated distance` : `Delivering near ${location.address.split(',')[0]} · straight-line distances`}</p></div></div>
              <div className="filters">
                <label className="search"><Search size={18} /><input aria-label="Search restaurants or dishes" placeholder="Search restaurants or dishes" value={query} onChange={event => { setCatalogLoading(true); setQuery(event.target.value); }} maxLength={100} /></label>
                <button className="filter-pill advanced-trigger" onClick={() => openDialog('filters')}><SlidersHorizontal size={17} /> Filters{[price,filterDiet,sort !== 'recommended'].filter(Boolean).length > 0 && <b>{[price,filterDiet,sort !== 'recommended'].filter(Boolean).length}</b>}</button>
              </div>
              <div className="quick-filters" aria-label="Quick filters">
                <button className="filter-pill" aria-pressed={fast} onClick={() => { setCatalogLoading(true); setFast(!fast); }}><Clock3 size={15} /> Under 30 min</button>
                <button className="filter-pill" aria-pressed={topRated} onClick={() => { setCatalogLoading(true); setTopRated(!topRated); }}><Star size={15} /> 4.0+</button>
                <button className="filter-pill" aria-pressed={filterDiet === 'veg'} onClick={() => { setCatalogLoading(true); setFilterDiet(filterDiet === 'veg' ? '' : 'veg'); }}><Leaf size={15} /> Vegetarian</button>
                <button className="filter-pill" aria-pressed={openOnly} onClick={() => { setCatalogLoading(true); setOpenOnly(!openOnly); }}>Open now</button>
                <button className="filter-pill" aria-pressed={sort === 'distance'} onClick={() => { setCatalogLoading(true); setSort(sort === 'distance' ? 'recommended' : 'distance'); }}>Nearest</button>
                {price && <button className="filter-pill" aria-label="Remove price filter" aria-pressed="true" onClick={() => setPrice('')}>Under ₹{Math.ceil(Number(price))} <X size={13} /></button>}
                {filterDiet && filterDiet !== 'veg' && <button className="filter-pill" aria-label="Remove dietary filter" aria-pressed="true" onClick={() => setFilterDiet('')}>{dietLabels[filterDiet]} <X size={13} /></button>}
                {sort !== 'recommended' && sort !== 'distance' && <button className="filter-pill" aria-label="Remove sort" aria-pressed="true" onClick={() => setSort('recommended')}>{sortLabels[sort as keyof typeof sortLabels]} <X size={13} /></button>}
              </div>
              {catalogError && <p role="alert" className="feedback error">{catalogError}</p>}
              {catalogLoading ? <div className="restaurant-grid" aria-label="Loading restaurants">{Array.from({ length: 6 }, (_, i) => <div className="skeleton" key={i} />)}</div> : (
                [{ name: 'Delivering now', open: true }, { name: 'Opening later', open: false }].map(section => {
                  const available = restaurants.filter(restaurant => restaurant.enabled && restaurant.open === section.open);
                  if (!section.open && (!available.length || openOnly)) return null;
                  if (section.open && !restaurants.some(restaurant => restaurant.enabled)) return null;
                  return <section className={section.open ? 'result-section' : 'result-section later'} key={section.name}>
                    <h3>{section.name}</h3>
                    {!available.length && <p className="empty-line">No matching restaurants are open right now. Browse upcoming menus below.</p>}
                    <div className="restaurant-grid">{available.map((restaurant, index) => <button key={restaurant.id} className="restaurant" onClick={() => showMenu(restaurant.id)}>
                      <span className="restaurant-art">
                        <FoodPhoto photo={restaurantPhoto(restaurant, true)} className="restaurant-photo" sizes="(max-width: 700px) 48vw, 370px" early={section.open && index < 3} />
                        {!section.open && <span className="availability">{availability(restaurant)}</span>}
                      </span>
                      <span className="restaurant-copy">
                        <span className="restaurant-title"><strong>{restaurant.name}</strong><span><Star size={13} fill="currentColor" />{restaurant.rating.toFixed(1)}</span></span>
                        <small>{restaurant.cuisine} · {restaurant.distance_km} km{restaurant.pure_veg && ' · Pure veg'}</small>
                        {query && restaurant.dishes?.[0] && <span className="restaurant-match">{restaurant.dishes[0].name}</span>}
                        <span className="restaurant-estimate">{restaurant.open && restaurant.eta_minutes ? `${restaurant.eta_minutes} min` : 'Browse menu'}{restaurant.from_price ? ` · from ${money.format(restaurant.from_price)}` : ''}<ChevronRight size={16} /></span>
                      </span>
                    </button>)}</div>
                  </section>;
                })
              )}
              {!catalogLoading && !catalogError && !restaurants.some(item => item.enabled) && <div className="catalog-empty">
                <h3>{discovery?.reason === 'pure_vegetarian' ? 'No pure vegetarian menus nearby' : discovery?.reason === 'outside_service_area' ? 'No restaurants in range' : discovery?.reason === 'matching_restaurants_closed' ? 'Matching restaurants are closed' : 'No matches for these filters'}</h3>
                <p>{discovery?.next_matching_open_ist ? 'Matching menus reopen ' + nextOpening(discovery.next_matching_open_ist) + '.' : profile?.vegMode === 'restaurants' ? 'These menus are mixed. You can still browse eligible vegetarian dishes.' : discovery?.reason === 'outside_service_area' ? 'Try another delivery location to see serviceable restaurants.' : 'Try another dish or adjust your filters.'}</p>
                {profile?.vegMode === 'restaurants' ? <button className="primary" onClick={() => openDialog('vegetarian')}>Change vegetarian mode</button> : discovery?.reason === 'outside_service_area' ? <button className="secondary" onClick={() => showLocation('manual')}>Change location</button> : <button className="secondary" onClick={resetFilters}>Clear filters</button>}
              </div>}
              <p className="photo-note">Food images are representative. Prices start at the lowest matching dish price. <a href="/food/SOURCES.md">Photo credits</a></p>
            </>}
          </>}
        </section>}
        {panel === 'orders' && <OrdersPanel order={orderLink?.startsWith('review-') ? null : order} orders={orders} account={profile?.email ?? profile?.name} locked={locked} onSignIn={() => openDialog('auth')}
          onCancel={() => openDialog('cancel')} onMore={moreOrders ? () => void perform(async () => {
            const result = await api<{ orders: Listed[]; hasMore: boolean }>('orders?offset=' + orders.length);
            setOrders(current => [...current, ...result.orders.filter(entry => !current.some(existing => existing.id === entry.id))]);
            setMoreOrders(result.hasMore);
          }, 'page') : undefined} onTrack={id => void perform(async () => {
            const tracked = await api<Order>('order-status/' + id);
            setOrder(tracked); setLinkedReview(null); setLinkedAck(false);
            const hash = 'order-' + id;
            window.history.pushState(null, '', '#' + hash);
            setOrderLink(hash); content.current?.scrollTo({ top: 0 });
          }, 'page')}>
          {profile && linkedReview && orderLink === 'review-' + linkedReview.confirmation_id && <OrderReview
            preview={linkedReview} locked={locked} ack={linkedAck} account={profile.email}
            onAck={setLinkedAck} onPlace={() => void placeLinkedReview()} onBack={() => selectPanel('orders')} />}
        </OrdersPanel>}
        {panel !== 'genie' && (failure || notice) && <p className={'panel-feedback feedback ' + (failure ? 'error' : '')} role={failure ? 'alert' : 'status'}>{failure || notice}</p>}
      </main>

    </div>
    {(panel !== 'orders' || count > 0) && <div ref={dock} className={`bottom-dock ${panel === 'genie' ? 'genie-dock' : ''}`}>
      {count > 0 && <button className="dock-cart primary" aria-label="View cart" onClick={() => openDialog('cart')}><ShoppingBag size={17} /><span key={`${count}-${cart!.total}`} className="changing-value">{count} {count === 1 ? 'item' : 'items'} · {money.format(cart!.total)}</span><span>View cart <ArrowRight size={16} /></span></button>}
      {panel === 'genie' && (failure || notice) && <div className={'feedback ' + (failure ? 'error' : '')} role={failure ? 'alert' : 'status'}>{failure || notice}
        {failure && retryTurn && <button className="text-button" onClick={() => void sendChat(retryTurn.text, retryTurn)}>Recover reply</button>}
      </div>}
      {panel !== 'orders' && <GenieComposer value={message} onChange={setMessage} onSend={() => void sendChat(message)} input={chatInput}
        locked={locked} busy={busy} floating={panel === 'browse'} diet={profile?.diet === 'jain' ? 'jain' : vegetarianImagery ? 'veg' : undefined} />}
    </div>}
    {!loading && !profile && welcome && !dialog && <dialog open className="welcome-dialog" aria-labelledby="welcome-title" onKeyDown={event => { if (event.key === 'Escape') dismissWelcome(); }}>
      <button className="close-button" aria-label="Close welcome" onClick={dismissWelcome}><X size={20} /></button>
      <span className="brand-mark"><Mark /></span>
      <h2 id="welcome-title">Welcome to Twiggy</h2>
      <p className="subtitle">Discover nearby restaurants or ask Genie to help you choose.</p>
      <div className="onboarding-actions">
        <button className="primary" onClick={() => { openDialog('auth'); setRegistering(true); }}>Create an account</button>
        <button className="secondary" onClick={() => openDialog('auth')}>Sign in</button>
        <button className="text-button" onClick={dismissWelcome}>Continue as a guest</button>
      </div>
    </dialog>}
    <dialog ref={modal} inert={!dialog} className={'modal ' + (dialogView === 'cart' ? 'cart-modal' : dialogView === 'filters' ? 'filter-modal' : '')} onClose={event => { if (!event.currentTarget.open && dialog) openDialog(null); }} aria-label={dialogView === 'cart' ? 'Your cart' : dialogView === 'profile' ? 'Account preferences' : dialogView === 'assistants' ? 'Connected assistants' : dialogView === 'location' ? 'Delivery location' : dialogView === 'vegetarian' ? 'Vegetarian mode' : dialogView === 'cancel' ? 'Cancel order' : dialogView === 'filters' ? 'Discovery filters' : 'Sign in'}>
      <button className="close-button" aria-label="Close" onClick={() => openDialog(null)}><X size={20} /></button>
      {dialogView === 'cart' && <CartPanel cart={cart} preview={preview} count={count} locked={locked} green={green} ack={ack}
        onChange={(id, quantity) => void changeItem(id, quantity)} onAck={setAck}
        onPlace={() => void placeCheckout()} onReview={() => void startPreview()}
        onBack={() => { setPreview(null); setAck(false); }} onDiscover={() => { openDialog(null); selectPanel('browse'); }} />}
      {dialogView === 'filters' && <><h2>Filters</h2><p className="subtitle">Adjust this search. Account dietary and allergy preferences still apply.</p>
        <div className="filter-form">
          <label>Sort by<select aria-label="Sort restaurants" value={sort} onChange={event => setSort(event.target.value)}>{Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Dish price<select aria-label="Maximum dish price" value={price} onChange={event => setPrice(event.target.value)}><option value="">Any price</option><option value="199.99">Under ₹200</option><option value="299.99">Under ₹300</option><option value="499.99">Under ₹500</option></select></label>
          <label>Dietary filter<select aria-label="Dietary filter" value={filterDiet} onChange={event => setFilterDiet(event.target.value)}><option value="">All eligible dishes</option>{diets.filter(value => value !== 'nonveg').map(value => <option key={value} value={value}>{dietLabels[value]}</option>)}</select></label>
          <div className="filter-footer"><button className="text-button" onClick={resetFilters}>Reset filters</button><button className="primary" onClick={() => openDialog(null)}>Show results</button></div>
        </div>
      </>}
      {dialogView === 'cancel' && order && <><h2>Cancel this order?</h2><p className="subtitle">Order {order.order_id.slice(0, 8).toUpperCase()} · {money.format(order.total)}</p><div className="filter-footer">
        <button className="secondary" disabled={saving} onClick={() => openDialog(null)}>Keep order</button>
        <button className="primary" disabled={saving} onClick={() => void perform(async () => {
          setOrder(await tool('cancel_order', { order_id: order.order_id })); openDialog(null);
        })}>Yes, cancel order</button>
      </div></>}

      {dialogView === 'location' && (profile ? <AddressBook key={locationVersion} city={profile.city} activeId={profile.activeAddressId}
        initialAction={locationAction} suggested={!profile.address ? guestLocation : undefined}
        geocoding={geocoding} load={loadAddresses} lookup={body => api('location/lookup', body)} mutate={mutateAddress} /> :
      <LocationForm key={locationVersion} guest initialCity={guestLocation?.city ?? cities[0]} suggested={guestLocation} initialAction={locationAction}
        geocoding={geocoding} saving={false} lookup={body => api('guest/lookup', body)} onSave={selectGuestLocation} />)}
      {dialogView === 'vegetarian' && profile && <><div className="location-symbol"><Leaf size={25} /></div><h2>Vegetarian mode</h2><p className="subtitle">Choose which menus you see. Your dietary and allergy preferences still apply.</p>
        <div className="veg-options">{([
          ['off', 'Off', 'Browse all eligible menus.'],
          ['dishes', 'Vegetarian dishes', 'Vegetarian options from all restaurants, including mixed menus.'],
          ['restaurants', 'Pure vegetarian menus', 'Only restaurants where every supplied menu item is vegetarian.'],
        ] as const).map(([value, title, description]) => <button key={value} type="button" aria-pressed={profile.vegMode === value} disabled={locked} onClick={() => void perform(async () => {
          const result = await api<{ profile: Profile }>('preferences', { vegMode: value }); setProfile(result.profile);
          setMenu(null); setPreview(null); setAck(false); await refreshCart(); openDialog(null);
        })}><span><strong>{title}</strong><small>{description}</small></span><span className="radio-dot" /></button>)}</div>
      </>}
      {dialogView === 'auth' && <><h2>{registering ? 'Create your account' : 'Sign in to Twiggy'}</h2><p className="subtitle">{needsAuthForDraft ? 'Your request is saved as a draft. Sign in or create an account to ask Genie.' : 'Save your preferences and pick up where you left off.'}</p>
        <form onSubmit={event => void signIn(event)} aria-busy={saving} key={String(registering)}>
          {registering && <><label>Name<input name="name" autoComplete="name" required maxLength={80} /></label><label>City<select name="city" aria-label="City">{cities.map(city => <option key={city}>{city}</option>)}</select></label></>}
          <label>Email<input name="email" type="email" autoComplete="email" required /></label><label>Password<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={10} maxLength={128} /></label>
          <button className="primary full" disabled={saving}>{saving ? 'Please wait…' : registering ? 'Create account' : 'Sign in'} <ArrowRight size={16} /></button>
        </form><button className="text-button auth-switch" disabled={saving} onClick={() => { setRegistering(!registering); dialogGeneration.current++; setDialogError(''); }}>{registering ? 'Already have an account? Sign in' : 'New to Twiggy? Create an account'}</button>
      </>}
      {dialogView === 'assistants' && dialog === 'assistants' && profile && <ConnectedAssistants account={profile.email ?? profile.name}
        load={assistants} change={changeAssistant} onOrders={() => { openDialog(null); selectPanel('orders'); }} />}
      {dialogView === 'profile' && profile && <><h2>Account preferences</h2><p className="subtitle">Dietary preferences apply to Discover, Genie and MCP.</p>
        <form onSubmit={event => void saveProfile(event)}>
          <label>Name<input name="name" required defaultValue={profile.name} maxLength={80} /></label>
          <label>Diet<select name="diet" defaultValue={profile.diet}>{diets.map(value => <option value={value} key={value}>{dietLabels[value]}</option>)}</select></label>
          <label>Default budget (₹)<input name="budget" type="number" min="0.01" max="100000" step="0.01" defaultValue={profile.budget ?? ''} /></label>
          <fieldset><legend>Allergens to avoid</legend><div className="checks">{allergens.map(value => <label className="check" key={value}><input type="checkbox" name="allergens" value={value} defaultChecked={profile.allergens.includes(value)} />{value.replaceAll('_', ' ')}</label>)}</div></fieldset>
          <button className="primary full" disabled={saving}>Save preferences <ArrowRight size={16} /></button>
        </form>
        {dialog === 'profile' && <label>Voice language<select defaultValue={voiceLanguage()} onChange={event => localStorage.setItem(voiceLanguageKey, event.target.value)}><option value="en-IN">English (India)</option><option value="hi-IN">Hindi</option></select></label>}
        {dialog === 'profile' && <FoodMemorySettings access={memory} />}
        <div className="profile-extra"><button className="text-button" disabled={saving} onClick={() => openDialog('assistants')}>Connected assistants</button>
          <button className="text-button" disabled={saving} onClick={() => void perform(async () => {
            await api('auth/logout', {}); setProfile(null); setMessages([]); setThreadId(null); setOlder(null); setRetryTurn(null); setHistoryOpen(false); replaceCart(null); setPreview(null); setOrder(null); setOrders([]); setRestaurants([]); setMenu(null); setAck(false); setMessage(''); guestDraft.current = ''; setNeedsAuthForDraft(false); setGuestLocation(undefined);
            try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(guestLocationKey); } catch { /* Storage is optional. */ }
            openDialog(null); selectPanel('browse');
          })}>Sign out</button></div>
      </>}
      {dialogError && <p className="feedback error" role="alert">{dialogError}</p>}
    </dialog>
  </div>;
}
