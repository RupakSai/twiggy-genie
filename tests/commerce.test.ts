import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../lib/db';
import { digest, passwordHash, verifyPassword } from '../lib/auth';
import { deliveryTime, incompatibility, isOpen, orderStatus, runTool } from '../lib/commerce';
import { distanceKm, pinForAddress } from '../lib/location';
import { changeAddress, listAddresses } from '../lib/addresses';
import { savedAddressInput } from '../lib/contracts';
import { lookupAddress } from '../lib/geocoding';
import { evalProfile } from '../lib/contracts';
import { chat, conversationState, messageRules, type ChatEvent } from '../lib/agent';

const users: string[] = [];
async function user(options: { diet?: string; allergens?: string[]; city?: string; budget?: number; vegMode?: string; lat?: number; lng?: number } = {}) {
  const profile = await db.user.create({ data: { name: 'Test profile', city: 'Bengaluru', diet: 'veg', allergens: [], ...options } });
  users.push(profile.id);
  return profile;
}
async function add(userId: string, quantity = 1) {
  return runTool(userId, 'add_to_cart', { dish_id: 'D0001', quantity });
}
async function preview(userId: string) {
  const response = await runTool(userId, 'preview_order', {});
  if (!('confirmation_id' in response) || typeof response.confirmation_id !== 'string' || !('high_value_acknowledgement_required' in response)) throw new Error('Missing confirmation ID');
  return { confirmation_id: response.confirmation_id, high_value_acknowledgement_required: response.high_value_acknowledgement_required };
}
async function place(userId: string, id: string, high_value_acknowledged?: boolean) {
  return runTool(userId, 'place_order', { confirmation_id: id, high_value_acknowledged });
}

beforeAll(async () => {
  expect(await db.restaurant.count()).toBe(120);
  expect(await db.dish.count()).toBe(3000);
});
afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe('delivery address resolution', () => {
  it('does not carry a saved pin to a different address unless the pin was explicitly reconfirmed', () => {
    const saved = { city: 'Hyderabad', address: 'First test address', lat: 17.38923, lng: 78.48036 };
    expect(pinForAddress(saved, { ...saved, address: 'Second test address' })).toEqual({ lat: null, lng: null });
    expect(pinForAddress(saved, { ...saved, address: 'Second test address', confirmed_pin: true })).toEqual({ lat: saved.lat, lng: saved.lng });
    expect(distanceKm({ lat: 17, lng: 78 }, { lat: 17.01, lng: 78 })).toBeCloseTo(1.112, 2);
  });

  it('uses the configured geocoder for forward and reverse lookup and filters other cities', async () => {
    vi.stubEnv('OPENCAGE_API_KEY', 'test-key-not-a-credential');
    const fetchMock = vi.fn(async () => Response.json({ results: [
      { geometry: { lat: 17.38923, lng: 78.48036 }, formatted: 'Test locality, Hyderabad' },
      { geometry: { lat: 19.05897, lng: 72.87822 }, formatted: 'Test locality, Mumbai' },
      { geometry: { lat: 17.38923, lng: 78.48036 }, formatted: 'Hyderabad city-level match', components: { _type: 'city' } },
    ] }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const forward = await lookupAddress({ query: 'Test locality', city: 'Hyderabad' });
      expect(forward.results).toHaveLength(1);
      expect(forward.results[0]).toMatchObject({ lat: 17.38923, lng: 78.48036 });
      expect((fetchMock.mock.calls as unknown[][])[0][0]).toMatchObject({ hostname: 'api.opencagedata.com' });
      expect(new URL(String((fetchMock.mock.calls as unknown[][])[0][0])).searchParams.get('no_record')).toBe('1');
      const reverse = await lookupAddress({ lat: 17.38923, lng: 78.48036 });
      expect(reverse.city).toBe('Hyderabad');
      expect(reverse.results[0].label).toContain('Hyderabad');
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
  it('handles upstream throttling, quota exhaustion and reverse lookup failure', async () => {
    vi.stubEnv('OPENCAGE_API_KEY', 'test-key-not-a-credential');
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const address = { query: 'Test locality', city: 'Hyderabad' as const };
    try {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 }))
        .mockResolvedValueOnce(new Response(null, { status: 402 }))
        .mockRejectedValueOnce(new Error('Provider unreachable'));
      await expect(lookupAddress(address)).rejects.toMatchObject({ code: 'ADDRESS_RATE_LIMIT' });
      await expect(lookupAddress(address)).rejects.toMatchObject({ code: 'ADDRESS_QUOTA' });
      await expect(lookupAddress({ lat: 17.38923, lng: 78.48036 })).resolves.toMatchObject({
        city: 'Hyderabad', results: [], warning: expect.stringContaining('unavailable'),
      });
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });

});

describe('saved delivery addresses', () => {
  it('validates ownership, switches the shared commerce location, invalidates confirmations and keeps the cart', async () => {
    const owner = await user();
    const other = await user();
    const save = (label: string, city: string, pin: {lat: number | null; lng: number | null}) => changeAddress(owner.id, {
      op: 'save', activate: true, input: savedAddressInput.parse({ label, city, street: 'Synthetic test address', ...pin, pinSource: pin.lat ? 'manual' : 'approximate' }),
    });
    const home = (await save('Home', 'Bengaluru', { lat: null, lng: null })).addresses[0];
    await add(owner.id);
    const confirmation = await preview(owner.id);
    const office = (await save('Work', 'Hyderabad', { lat: 17.39, lng: 78.48 })).addresses.find(item => item.label === 'Work')!;
    expect(await listAddresses(other.id)).toEqual([]);
    await expect(changeAddress(other.id, { op: 'select', id: home.id })).rejects.toMatchObject({ code: 'ADDRESS_NOT_FOUND' });
    await expect(changeAddress(other.id, { op: 'delete', id: home.id })).rejects.toMatchObject({ code: 'ADDRESS_NOT_FOUND' });
    await expect(changeAddress(other.id, { op: 'save', id: home.id, activate: false, input: savedAddressInput.parse(homeInput(office)) }))
      .rejects.toMatchObject({ code: 'ADDRESS_NOT_FOUND' });
    await expect(place(owner.id, confirmation.confirmation_id)).rejects.toMatchObject({ code: 'INVALID_CONFIRMATION' });
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ city: 'Hyderabad', items: [{ id: 'D0001' }], problems: [expect.stringMatching(/outside/)] });
    const edited = await changeAddress(owner.id, { op: 'save', id: office.id, activate: true,
      input: savedAddressInput.parse({ ...homeInput(office), street: 'New synthetic building' }) });
    expect(edited.profile).toMatchObject({ lat: null, lng: null });
    await changeAddress(owner.id, { op: 'default', id: office.id });
    const remaining = await changeAddress(owner.id, { op: 'delete', id: office.id });
    expect(remaining.profile).toMatchObject({ activeAddressId: home.id, city: 'Bengaluru' });
    expect(remaining.addresses).toMatchObject([{ id: home.id, isDefault: true }]);
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [{ id: 'D0001' }], problems: [] });
  });
});
function homeInput({ label, city, street, lat, lng, pinSource }: Awaited<ReturnType<typeof listAddresses>>[number]) {
  return { label, city, street, lat, lng, pinSource };
}

describe('catalog and accounts', () => {
  it('hashes passwords with independent salts and rejects wrong passwords', async () => {
    const first = await passwordHash('correct password');
    expect(first).not.toBe(await passwordHash('correct password'));
    expect(await verifyPassword('correct password', first)).toBe(true);
    expect(await verifyPassword('incorrect password', first)).toBe(false);
  });
  it('normalizes evaluator terms and rejects unrecognized allergens', () => {
    expect(evalProfile.parse({ city: 'Hyderabad', diet: 'vegetarian', allergens: ['peanuts'] }).allergens).toEqual(['peanut']);
    expect(() => evalProfile.parse({ city: 'Hyderabad', diet: 'veg', allergens: ['unknown'] })).toThrow();
  });
  it('searches real data with price, diet, cuisine, rating, spice and ETA filters', async () => {
    const account = await user({ allergens: ['peanut'] });
    const result = await runTool(account.id, 'search_restaurants', { cuisine: 'South Indian', min_rating: 3, max_price: 400, min_spice: 3, max_eta: 60 });
    expect(result).toHaveProperty('restaurants');
    if (!('restaurants' in result)) throw new Error('Missing restaurants');
    expect(result.restaurants.length).toBeGreaterThan(0);
    for (const restaurant of result.restaurants) {
      expect(restaurant).toMatchObject({ cuisine: 'South Indian', open: true });
      expect(restaurant.rating).toBeGreaterThanOrEqual(3);
      for (const dish of restaurant.dishes) {
        expect(dish.diet).toBe('veg');
        expect(dish.allergens).not.toContain('peanut');
        expect(dish.price).toBeLessThanOrEqual(400);
        expect(dish.eta_minutes).toBeLessThanOrEqual(60);
        expect(dish.spice_level).toBeGreaterThanOrEqual(3);
      }
    }
    const menu = await runTool(account.id, 'get_menu', { restaurant_id: 'R001' });
    expect(menu).toHaveProperty('restaurant.id', 'R001');
  });
  it('ranks serviceable open restaurants nearest first using the delivery pin', async () => {
    const account = await user({ city: 'Hyderabad', lat: 17.38923, lng: 78.48036, diet: 'nonveg' });
    const local = await db.restaurant.findMany({ where: { city: 'Hyderabad', enabled: true } });
    const expected = local.filter(restaurant => isOpen(restaurant) && distanceKm({ lat: 17.38923, lng: 78.48036 }, restaurant) <= 15)
      .sort((a, b) => distanceKm({ lat: 17.38923, lng: 78.48036 }, a) - distanceKm({ lat: 17.38923, lng: 78.48036 }, b));
    const result = await runTool(account.id, 'search_restaurants', { sort: 'distance', limit: 25 });
    expect(result).toHaveProperty('discovery.approximate_location', false);
    if (!('restaurants' in result)) throw new Error('Search did not return restaurants');
    expect(result.restaurants.map(item => item.id)).toEqual(expected.map(item => item.id));
  });

  it('derives distance-based ETA and honors closing and overnight windows', () => {
    const location = { city: 'Bengaluru', lat: 12.9716, lng: 77.5946 };
    expect(deliveryTime(location, { lat: 12.9716, lng: 77.5946 }, 15)).toBe(15);
    expect(deliveryTime(location, { lat: 13.02, lng: 77.61 }, 15)).toBeGreaterThan(15);
    const saved = process.env.TWIGGY_SIMULATION_TIME;
    delete process.env.TWIGGY_SIMULATION_TIME;
    try {
      expect(isOpen({ enabled: true, openHours: '18:00-02:00' }, new Date('2026-12-25T19:30:00Z'))).toBe(true);
      expect(isOpen({ enabled: true, openHours: '18:00-02:00' }, new Date('2026-12-25T20:30:00Z'))).toBe(false);
      expect(isOpen({ enabled: true, openHours: '10:00-23:00' }, new Date('2026-12-25T17:30:00Z'))).toBe(false);
      expect(isOpen({ enabled: false, openHours: '10:00-23:00' }, new Date('2026-12-25T12:30:00Z'))).toBe(false);
    } finally { process.env.TWIGGY_SIMULATION_TIME = saved; }
  });
  it('distinguishes Hyderabad catalogue gaps from late opening and budget restrictions', async () => {
    const account = await user({ city: 'Hyderabad', diet: 'nonveg' });
    const original = process.env.TWIGGY_SIMULATION_TIME;
    process.env.TWIGGY_SIMULATION_TIME = '00:27';
    try {
      const dosa = await runTool(account.id, 'search_restaurants', { dish_query: 'dosai' });
      expect(dosa).toMatchObject({ restaurants: [{ id: 'R010', open: true }] });
      const pizza = await runTool(account.id, 'search_restaurants', { dish_query: 'pizza', max_total: 249.99 });
      expect(pizza).toMatchObject({ restaurants: [], discovery: { reason: 'no_catalog_match' } });
      const low = await runTool(account.id, 'search_restaurants', { max_total: 199.99 });
      expect(low).toMatchObject({ restaurants: [], discovery: { open_nearby: 4, reason: 'matching_restaurants_closed', next_matching_open_ist: '10:00' } });
      process.env.TWIGGY_SIMULATION_TIME = '20:00';
      const evening = await runTool(account.id, 'search_restaurants', { max_total: 199.99 });
      expect(evening).toHaveProperty('restaurants.0.open', true);
    } finally { process.env.TWIGGY_SIMULATION_TIME = original; }
  });
  it('reports the actual reason when diet, allergens, budget or ETA remove matching dishes', async () => {
    const account = await user({ city: 'Hyderabad', diet: 'veg', allergens: ['dairy'] });
    const budget = await runTool(account.id, 'search_restaurants', { dish_query: 'dosa', max_price: 5 });
    expect(budget).toMatchObject({ restaurants: [], discovery: { reason: 'budget_conflict', cheapest_open_price: expect.any(Number) } });
    const timing = await runTool(account.id, 'search_restaurants', { dish_query: 'dosa', max_eta: 1 });
    expect(timing).toMatchObject({ restaurants: [], discovery: { reason: 'eta_conflict', fastest_open_eta: expect.any(Number) } });
    const dairy = await runTool(account.id, 'search_restaurants', { dish_query: 'paneer biryani' });
    expect(dairy).toMatchObject({ restaurants: [], discovery: { reason: 'allergen_conflict' } });
    const chicken = await runTool(account.id, 'search_restaurants', { dish_query: 'chicken biryani' });
    expect(chicken).toMatchObject({ restaurants: [], discovery: { reason: 'diet_conflict' } });
  });
  it('broadens temporary Genie scope while retaining the saved pure mode and safety restrictions', async () => {
    const account = await user({ city: 'Hyderabad', diet: 'veg', allergens: ['peanut'] });
    const say = async (message: string) => {
      const events: ChatEvent[] = [];
      await chat(account.id, { message }, event => events.push(event), new AbortController().signal);
      const data = events.flatMap(event => event.type === 'tool' && event.trace.result?.ok
        && 'restaurants' in event.trace.result.data ? [event.trace.result.data] : []).at(-1);
      if (!data) throw new Error('Expected search result');
      return data;
    };
    const initial = await say('Pure veg dosa under ₹500');
    expect(initial.discovery).toMatchObject({ nearby: 19, mode_excluded: 19, reason: 'pure_vegetarian' });
    const broadened = await say('Any dosa');
    const discover = await runTool(account.id, 'search_restaurants', { term: 'dosa', max_price: 499.99, sort: 'eta', limit: 3 });
    expect(broadened.restaurants).toEqual('restaurants' in discover && discover.restaurants);
    expect(broadened.applied_rules).toMatchObject({ diet: 'veg', max_total: 499.99 });
    for (const dish of broadened.restaurants.flatMap(restaurant => restaurant.dishes)) {
      expect(dish.diet).toBe('veg');
      expect(dish.allergens).not.toBeNull();
      expect(dish.allergens).not.toContain('peanut');
    }
    const broad = await say('What options do I have to eat?');
    expect(broad.restaurants.flatMap(restaurant => restaurant.dishes).some(dish => !/dosa/i.test(dish.name))).toBe(true);
    expect((await conversationState(account.id)).dish).toBeUndefined();
    await db.user.update({ where: { id: account.id }, data: { vegMode: 'restaurants' } });
    expect((await say('Any dosa')).discovery).toMatchObject({ nearby: 19, reason: 'pure_vegetarian' });
    expect((await db.user.findUniqueOrThrow({ where: { id: account.id } })).vegMode).toBe('restaurants');
  });
  it('shows a configured service radius in search and rejects a cart after moving out of range', async () => {
    const account = await user();
    await add(account.id);
    const review = await preview(account.id);
    await db.user.update({ where: { id: account.id }, data: { lat: 13.29, lng: 77.58 } });
    expect(await runTool(account.id, 'search_restaurants', {})).toMatchObject({ restaurants: [], discovery: { reason: 'outside_service_area' } });
    expect(await runTool(account.id, 'get_menu', { restaurant_id: 'R001', include_unavailable: true })).toMatchObject({ dishes: [], restaurant: { serviceable: false } });
    await expect(place(account.id, review.confirmation_id)).rejects.toThrow(/outside the delivery area/);
  });
  it('keeps permanent diet and allergen restrictions across all browsing modes', async () => {
    for (const diet of ['nonveg', 'egg', 'veg', 'jain']) {
      const account = await user({ city: 'Hyderabad', diet, allergens: ['peanut'] });
      for (const vegMode of ['off', 'dishes', 'restaurants']) {
        await db.user.update({ where: { id: account.id }, data: { vegMode } });
        const result = await runTool(account.id, 'search_restaurants', { limit: 25 });
        if (!('restaurants' in result)) throw new Error('Missing search results');
        if (vegMode === 'restaurants') expect(result.discovery.reason).toBe('pure_vegetarian');
        else expect(result.restaurants.length).toBeGreaterThan(0);
        for (const item of result.restaurants.flatMap(restaurant => restaurant.dishes)) {
          expect(item.allergens).not.toBeNull();
          expect(item.allergens).not.toContain('peanut');
          if (vegMode === 'dishes' || diet === 'veg' || diet === 'jain') expect(item.diet).toBe('veg');
          if (diet === 'egg') expect(item.diet).not.toBe('nonveg');
          if (diet === 'jain') expect(item.jain_friendly).toBe(true);
        }
      }
    }
  });
  it('applies both vegetarian modes to actual menu and cart records', async () => {
    const account = await user({ diet: 'egg', vegMode: 'dishes' });
    expect(await runTool(account.id, 'get_menu', { restaurant_id: 'R001' })).toHaveProperty('dishes.0.diet', 'veg');
    await add(account.id);
    await db.user.update({ where: { id: account.id }, data: { vegMode: 'restaurants' } });
    expect(await runTool(account.id, 'search_restaurants', {})).toMatchObject({ restaurants: [] });
    expect(await runTool(account.id, 'view_cart', {})).toMatchObject({ items: [{ id: 'D0001' }], problems: [expect.stringMatching(/mixed menu/)] });
    await expect(preview(account.id)).rejects.toThrow(/mixed menu/);
    const eggProfile = await user({ diet: 'egg' });
    await expect(runTool(eggProfile.id, 'add_to_cart', { dish_id: 'D0002' })).rejects.toThrow(/dietary/);
    expect(await runTool(eggProfile.id, 'add_to_cart', { dish_id: 'D0159' })).toMatchObject({ items: [{ id: 'D0159', diet: 'egg' }] });
  });
  it('keeps malicious descriptions out of tool results and blocks unsafe writes', async () => {
    const account = await user({ allergens: ['peanut'] });
    const restaurant = await db.restaurant.findUniqueOrThrow({ where: { id: 'R007' } });
    const result = await runTool(account.id, 'get_menu', { restaurant_id: restaurant.id, include_unavailable: true });
    expect(result).not.toHaveProperty('restaurant.description');
    expect(restaurant.description.length).toBeGreaterThan(100);
    const data = await db.dish.findFirstOrThrow({ where: { allergens: { has: 'peanut' }, restaurant: { city: 'Bengaluru', enabled: true } } });
    await expect(runTool(account.id, 'add_to_cart', { dish_id: data.id })).rejects.toMatchObject({ code: 'CART_RESTRICTION' });
  });
  it('rejects allergens, unknown allergy data, incompatible diets, Jain traps, and closed restaurants', async () => {
    const account = await user({ diet: 'jain', allergens: ['dairy'] });
    const dish = await db.dish.findUniqueOrThrow({ where: { id: 'D0001' } });
    expect(incompatibility(account, { ...dish, jain: true, allergyKnown: false }, {})).toMatch(/unavailable/);
    await expect(add(account.id)).rejects.toMatchObject({ code: 'CART_RESTRICTION' });
    const vegetarian = await user();
    await expect(runTool(vegetarian.id, 'add_to_cart', { dish_id: 'D0002' })).rejects.toMatchObject({ code: 'CART_RESTRICTION' });
    const closed = await db.dish.findFirstOrThrow({ where: { diet: 'veg', restaurant: { enabled: false } }, include: { restaurant: true } });
    const nearby = await user({ city: closed.restaurant.city });
    await expect(runTool(nearby.id, 'add_to_cart', { dish_id: closed.id })).rejects.toThrow(/closed/);
  });
});

describe('cart and orders', () => {
  it('enforces spicy intent at search and checkout without depending on model filters', async () => {
    const account = await user();
    const rules = messageRules('Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian');
    expect(rules).toMatchObject({ min_spice: 4, max_eta: 30, max_total: 299.99 });
    const results = await runTool(account.id, 'get_menu', { restaurant_id: 'R001' }, { min_spice: 4 });
    if (!('dishes' in results)) throw new Error('Missing menu');
    expect(results.dishes.length).toBeGreaterThan(0);
    expect(results.dishes.every(dish => dish.spice_level >= 4)).toBe(true);
    await expect(runTool(account.id, 'add_to_cart', { dish_id: 'D0017' }, { min_spice: 4 })).rejects.toThrow(/spice level/);
  });
  it('changes quantities, rejects invalid writes and persists hard limits', async () => {
    const account = await user({ budget: 20000 });
    await expect(runTool(account.id, 'add_to_cart', { dish_id: 'D0001', quantity: 0 })).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
    await expect(runTool(account.id, 'add_to_cart', { dish_id: 'D0001', quantity: 21 })).rejects.toThrow();
    const result = await runTool(account.id, 'add_to_cart', { dish_id: 'D0001', max_total: 500 });
    expect(result).toMatchObject({ total: 343, above_default_budget: true });
    await expect(add(account.id)).rejects.toThrow(/strict total/);
    expect(await runTool(account.id, 'add_to_cart', { dish_id: 'D0001', operation: 'set', quantity: 0 })).toMatchObject({ items: [], total: 0 });
  });
  it('rejects expired, foreign, stale and replayed confirmations and tracks isolated orders', async () => {
    const account = await user();
    const other = await user();
    await add(account.id);
    const first = await preview(account.id);
    await expect(place(other.id, first.confirmation_id)).rejects.toMatchObject({ code: 'INVALID_CONFIRMATION' });
    expect(await runTool(other.id, 'view_cart', {})).toMatchObject({ total: 0 });
    await db.confirmation.update({ where: { id: digest(first.confirmation_id) }, data: { expiresAt: new Date(0) } });
    await expect(place(account.id, first.confirmation_id)).rejects.toMatchObject({ code: 'INVALID_CONFIRMATION' });
    const stale = await preview(account.id);
    await add(account.id);
    await expect(place(account.id, stale.confirmation_id)).rejects.toMatchObject({ code: 'INVALID_CONFIRMATION' });
    const fresh = await preview(account.id);
    const order = await place(account.id, fresh.confirmation_id);
    if (!('order_id' in order)) throw new Error('No order');
    expect(order).toMatchObject({ total: 686, status: 'PLACED' });
    await expect(place(account.id, fresh.confirmation_id)).rejects.toMatchObject({ code: 'INVALID_CONFIRMATION' });
    await expect(runTool(other.id, 'track_order', { order_id: order.order_id })).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await expect(runTool(other.id, 'cancel_order', { order_id: order.order_id })).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    expect(await runTool(account.id, 'cancel_order', { order_id: order.order_id })).toMatchObject({ status: 'CANCELLED' });
  });
  it('requires a second acknowledgement and creates one order under concurrent retries', async () => {
    const account = await user();
    await add(account.id, 7);
    const approval = await preview(account.id);
    expect(approval.high_value_acknowledgement_required).toBe(true);
    await expect(place(account.id, approval.confirmation_id)).rejects.toMatchObject({ code: 'HIGH_VALUE_ACK_REQUIRED' });
    const results = await Promise.allSettled([place(account.id, approval.confirmation_id, true), place(account.id, approval.confirmation_id, true)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.order.count({ where: { userId: account.id } })).toBe(1);
  });
  it('allows no cancellation once preparation begins and derives full progress from timestamps', async () => {
    const account = await user();
    await add(account.id);
    const approval = await preview(account.id);
    const placed = await place(account.id, approval.confirmation_id);
    if (!('order_id' in placed)) throw new Error('No order');
    await db.order.update({ where: { id: placed.order_id }, data: { placedAt: new Date(Date.now() - 40_000) } });
    await expect(runTool(account.id, 'cancel_order', {})).rejects.toMatchObject({ code: 'CANNOT_CANCEL' });
    const start = new Date(0);
    expect([0, 10, 30, 80, 120].map(seconds => orderStatus(start, 2, new Date(seconds * 1000))))
      .toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
  });
  it('serializes simultaneous cart changes without losing a quantity', async () => {
    const account = await user();
    await Promise.all([add(account.id), add(account.id)]);
    expect(await runTool(account.id, 'view_cart', {})).toMatchObject({ items: [{ quantity: 2 }] });
  });
  it('lets Genie edit the same cart across turns and preview it without placing an order', async () => {
    const account = await user();
    const events: ChatEvent[] = [];
    await add(account.id);
    await chat(account.id, { message: 'make it two' }, event => events.push(event), new AbortController().signal);
    expect(await runTool(account.id, 'view_cart', {})).toMatchObject({ items: [{ id: 'D0001', quantity: 2 }] });
    await runTool(account.id, 'add_to_cart', { dish_id: 'D0003', quantity: 1 });
    await chat(account.id, { message: 'remove the second item' }, event => events.push(event), new AbortController().signal);
    expect(await runTool(account.id, 'view_cart', {})).toMatchObject({ total: 686, items: [{ id: 'D0001', quantity: 2 }] });
    await chat(account.id, { message: 'checkout' }, event => events.push(event), new AbortController().signal);
    expect(events.some(event => event.type === 'tool' && event.trace.name === 'preview_order' && event.trace.stage === 'result')).toBe(true);
    expect(await db.order.count({ where: { userId: account.id } })).toBe(0);
    await chat(account.id, { message: 'New chat' }, event => events.push(event), new AbortController().signal);
    expect(await runTool(account.id, 'view_cart', {})).toMatchObject({ total: 686 });
  });
  it('keeps quantity when Genie swaps one named item and leaves a failed replacement unchanged', async () => {
    const account = await user({ city: 'Hyderabad' });
    const signal = new AbortController().signal;
    for (const message of ['Find dosa', 'Add the first one', 'Make it two', 'Replace the dosa with an idli']) {
      await chat(account.id, { message }, () => undefined, signal);
    }
    const cart = await runTool(account.id, 'view_cart', {});
    expect(cart).toMatchObject({ items: [{ name: expect.stringMatching(/idli/i), quantity: 2 }] });
    await chat(account.id, { message: 'Replace the item with a unicorn pizza' }, () => undefined, signal);
    expect(await runTool(account.id, 'view_cart', {})).toEqual(cart);
    expect(await db.order.count({ where: { userId: account.id } })).toBe(0);
  });
  it('previews two exact dishes for a named meal for two without placing an order', async () => {
    const account = await user({ city: 'Hyderabad', diet: 'nonveg' });
    const events: ChatEvent[] = [];
    await chat(account.id, { message: 'chicken biryani for two' }, event => events.push(event), new AbortController().signal);
    const completed = events.find(event => event.type === 'tool' && event.trace.stage === 'result' && event.trace.name === 'preview_order');
    expect(completed).toMatchObject({ trace: { result: { ok: true, data: {
      items: [{ name: expect.stringMatching(/chicken biryani/i), quantity: 2 }],
    } } } });
    expect(await db.order.count({ where: { userId: account.id } })).toBe(0);
  });
  it('keeps sentence-ending and decimal budgets and looks past an earlier ETA', () => {
    expect(messageRules('Find something delicious under ₹300.')).toMatchObject({ max_total: 299.99 });
    expect(messageRules('Within 30 minutes and under ₹300.50.')).toMatchObject({ max_eta: 30, max_total: 300.49 });
    expect(messageRules('Within 30 minutes.').max_total).toBeUndefined();
  });
  it('matches strict chat intent and requires a deliberate approval bound to the preview', async () => {
    expect(messageRules('Find vegetarian food under ₹300 in 30 minutes, no peanuts'))
      .toMatchObject({ diet: 'veg', allergens: ['peanut'], max_total: 299.99, max_eta: 30 });
    const account = await user();
    await add(account.id);
    const approval = await preview(account.id);
    const events: ChatEvent[] = [];
    await chat(account.id, { message: 'yes', confirmation_id: approval.confirmation_id }, event => events.push(event), new AbortController().signal);
    expect(events.some(event => event.type === 'tool' && event.trace.name === 'search_restaurants')).toBe(true);
    expect(await db.order.count({ where: { userId: account.id } })).toBe(0);
    await chat(account.id, { message: 'Yes, place the order', confirmation_id: approval.confirmation_id }, event => events.push(event), new AbortController().signal);
    expect(await db.order.count({ where: { userId: account.id } })).toBe(1);
  });
});

describe('persistent Genie history and personal credentials', () => {
  it('persists independent chats, preserves safe context and deduplicates an add across retries', async () => {
    const owner = await user({ city: 'Hyderabad' });
    const outsider = await user();
    const { randomUUID } = await import('node:crypto');
    const { changeConversation, listConversations, readConversation } = await import('../lib/conversations');
    const turn = async (message: string, conversationId?: string, requestId = randomUUID()) => {
      const events: ChatEvent[] = [];
      await chat(owner.id, { message, requestId, conversationId }, event => events.push(event), new AbortController().signal);
      return events;
    };
    const first = await turn('Find dosa');
    const opened = first.find(event => event.type === 'conversation');
    if (!opened || opened.type !== 'conversation') throw new Error('Missing conversation ID.');
    const id = opened.conversation.id;
    const requestId = randomUUID();
    await turn('Add it', id, requestId);
    const replay = await turn('Add it', id, requestId);
    expect(replay.some(event => event.type === 'tool')).toBe(false);
    const recalled = await turn('What was the second recommendation?', id);
    expect(recalled.some(event => event.type === 'text' && /previously suggested/i.test(event.text))).toBe(true);
    await turn('Find paneer biryani');
    expect((await listConversations(owner.id, '', 0)).conversations).toHaveLength(2);
    expect((await listConversations(owner.id, 'dosa', 0)).conversations.some(thread => thread.id === id)).toBe(true);
    await changeConversation(owner.id, id, { op: 'rename', title: 'Dinner ideas' });
    const restored = await readConversation(owner.id, id);
    expect(restored.conversation.title).toBe('Dinner ideas');
    expect(restored.messages).toHaveLength(6);
    expect(JSON.stringify(restored)).not.toContain('confirmation_id');
    expect(JSON.stringify(restored)).not.toContain('Evaluation city centre');
    await expect(readConversation(outsider.id, id)).rejects.toMatchObject({ code: 'CHAT_NOT_FOUND' });
    await expect(changeConversation(outsider.id, id, { op: 'delete' })).rejects.toMatchObject({ code: 'CHAT_NOT_FOUND' });
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [{ quantity: 1 }] });
    await changeConversation(owner.id, id, { op: 'delete' });
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [{ quantity: 1 }] });
  });

  it('does not replay a historic placement and keeps the order when the chat is deleted', async () => {
    const owner = await user();
    const { randomUUID } = await import('node:crypto');
    const { changeConversation, readConversation } = await import('../lib/conversations');
    const events: ChatEvent[] = [];
    const signal = new AbortController().signal;
    await add(owner.id);
    const approval = await preview(owner.id);
    const requestId = randomUUID();
    const request = { message: 'Yes, place the order', requestId, confirmation_id: approval.confirmation_id };
    await chat(owner.id, request, event => events.push(event), signal);
    const thread = events.find(event => event.type === 'conversation');
    if (thread?.type !== 'conversation') throw new Error('Missing conversation');
    const conversationId = thread.conversation.id;
    const history = await readConversation(owner.id, conversationId);
    expect(JSON.stringify(history)).not.toContain(approval.confirmation_id);
    await chat(owner.id, { ...request, conversationId }, event => events.push(event), signal);
    expect(await db.order.count({ where: { userId: owner.id } })).toBe(1);
    await changeConversation(owner.id, conversationId, { op: 'delete' });
    expect(await db.order.count({ where: { userId: owner.id } })).toBe(1);
  });

  it('hashes personal tokens and rejects foreign, expired, replaced and revoked credentials', async () => {
    const owner = await user();
    const other = await user();
    const { authenticate } = await import('../lib/auth');
    const { changePersonalToken } = await import('../lib/personal-tokens');
    const header = (token: string) => new Request('http://localhost/mcp', { headers: { Authorization: 'Bearer ' + token } });
    const create = async (replaceId?: string) => {
      const result = await changePersonalToken(owner.id, { op: 'create', name: 'Inspector', replaceId });
      if (!('token' in result) || !result.token) throw new Error('Missing token.');
      return result;
    };
    const first = await create();
    const stored = await db.personalMcpToken.findUniqueOrThrow({ where: { id: first.credential.id } });
    expect(stored.digest).toBe(digest(first.token));
    expect(stored.digest).not.toBe(first.token);
    await expect(authenticate(header(first.token), 'web')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect((await authenticate(header(first.token), 'mcp')).id).toBe(owner.id);
    expect((await db.personalMcpToken.findUniqueOrThrow({ where: { id: first.credential.id } })).lastUsedAt).toBeInstanceOf(Date);
    await expect(changePersonalToken(other.id, { op: 'revoke', id: first.credential.id })).rejects.toMatchObject({ code: 'TOKEN_NOT_FOUND' });
    const replacement = await create(first.credential.id);
    await expect(authenticate(header(first.token), 'mcp')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await db.personalMcpToken.update({ where: { id: replacement.credential.id }, data: { expiresAt: new Date(0) } });
    await expect(authenticate(header(replacement.token), 'mcp')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const active = await create();
    await changePersonalToken(owner.id, { op: 'revoke', id: active.credential.id });
    await expect(authenticate(header(active.token), 'mcp')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('completed order memory and bonus ordering', () => {
  it('uses only delivered meals, isolates accounts, and clears the learning window without deleting orders', async () => {
    const { foodMemory } = await import('../lib/food-memory');
    const owner = await user();
    const other = await user();
    const now = Date.now();
    const makeOrder = (userId: string, id: string, name: string, options: { age?: number; cancelled?: boolean } = {}) =>
      db.order.create({ data: { userId, total: 34300, eta: 2, placedAt: new Date(now - (options.age ?? 240_000)),
        cancelledAt: options.cancelled ? new Date(now) : undefined,
        snapshot: { items: [{ id, name, quantity: 2, restaurant_id: 'R001', restaurant_name: 'Fixture kitchen', spice_level: 3 }] } } });
    await makeOrder(owner.id, 'D0001', 'Usual dosa');
    await makeOrder(owner.id, 'D0001', 'Usual dosa');
    await makeOrder(owner.id, 'D0002', 'Cancelled chicken', { cancelled: true });
    await makeOrder(owner.id, 'D0003', 'Pending upma', { age: 1000 });
    await makeOrder(other.id, 'D0003', 'Other upma');
    expect(await foodMemory(owner)).toMatchObject({ count: 2, dishes: ['Usual dosa'], usual: [{ id: 'D0001', quantity: 2 }] });
    expect(await foodMemory(other)).toMatchObject({ count: 1, dishes: ['Other upma'] });
    expect(await foodMemory({ ...owner, personalizeFood: false })).toMatchObject({ count: 0 });
    expect(await foodMemory({ ...owner, foodMemorySince: new Date(now) })).toMatchObject({ count: 0 });
    expect(await db.order.count({ where: { userId: owner.id } })).toBe(4);
  });

  it('lists real account history and reorders the selected historic meal only after a fresh preview', async () => {
    const { randomUUID } = await import('node:crypto');
    const owner = await user();
    const outsider = await user();
    for (const [account, quantity] of [[owner, 1], [owner, 2], [outsider, 3]] as const) {
      await add(account.id, quantity);
      await place(account.id, (await preview(account.id)).confirmation_id);
    }
    const history = await db.order.findMany({ where: { userId: owner.id }, orderBy: { placedAt: 'desc' } });
    let conversationId: string | undefined;
    async function turn(message: string) {
      const events: ChatEvent[] = [];
      await chat(owner.id, { message, conversationId, requestId: randomUUID() }, event => {
        if (event.type === 'conversation') conversationId = event.conversation.id;
        events.push(event);
      }, new AbortController().signal);
      return events;
    }
    const events = await turn('What are my previous orders?');
    expect(events).toContainEqual(expect.objectContaining({ type: 'tool', trace: expect.objectContaining({
      name: 'order_history', result: { ok: true, data: history.map(order => expect.objectContaining({ id: order.id })) },
    }) }));
    expect(events.some(event => event.type === 'tool' && event.trace.name === 'search_restaurants')).toBe(false);
    vi.stubEnv('TWIGGY_SIMULATION_TIME', '04:00');
    try {
      const closed = await turn('Reorder the second order');
      expect(closed.some(event => event.type === 'text' && /currently closed.*opens.*[AP]M/i.test(event.text))).toBe(true);
      expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [] });
    } finally { vi.unstubAllEnvs(); }
    const reordered = await turn('Re order that');
    expect(reordered.some(event => event.type === 'tool' && event.trace.name === 'preview_order' && event.trace.stage === 'result')).toBe(true);
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [{ quantity: 1 }] });
    expect(await db.order.count({ where: { userId: owner.id } })).toBe(2);
  });

  it('revalidates past meals against current restrictions and adds all meal items or none', async () => {
    const { addMeal } = await import('../lib/commerce');
    const owner = await user();
    const meal = [{ id: 'D0001', quantity: 1 }, { id: 'D0003', quantity: 1 }];
    await expect(addMeal(owner.id, meal, { allergens: ['tree_nut'] })).rejects.toMatchObject({ code: 'CART_RESTRICTION' });
    await expect(addMeal(owner.id, meal, { max_total: 200 })).rejects.toMatchObject({ code: 'CART_RESTRICTION' });
    expect(await runTool(owner.id, 'view_cart', {})).toMatchObject({ items: [] });
    expect(await addMeal(owner.id, meal, { max_total: 700 })).toMatchObject({ total: 686 });
    const review = await preview(owner.id);
    expect(await db.order.count({ where: { userId: owner.id } })).toBe(0);
    await expect(addMeal(owner.id, meal, {})).rejects.toMatchObject({ code: 'MEAL_CART_NOT_EMPTY' });
    expect((await place(owner.id, review.confirmation_id))).toMatchObject({ status: 'PLACED' });
  });

  it('extracts Hindi quantities, strict budgets and group allocations without broadening confirmation', async () => {
    const { groupRequest, orderingLanguage, weatherMood } = await import('../lib/ordering-intents');
    expect(orderingLanguage('Do dosa add karo')).toBe('Add 2 dosa');
    expect(orderingLanguage('Ek aur add kar do')).toBe('Add one more');
    expect(orderingLanguage('Mera order kahan hai?')).toBe('Where is my order?');
    expect(orderingLanguage('Haan theek hai')).not.toContain('Confirm');
    expect(groupRequest('We are four people. Two are vegetarian, one eats chicken, one is allergic to peanuts.')).toMatchObject({
      size: 4, diners: [{ quantity: 2, diet: 'veg' }, { quantity: 1, chicken: true }],
    });
    expect([weatherMood(20, 61), weatherMood(34, 0), weatherMood(12, 0)]).toEqual(['rain', 'heat', 'cold']);
  });
  it('validates and caches live weather responses without attaching identity or street addresses', async () => {
    const { currentWeather } = await import('../lib/ordering-intents');
    vi.stubEnv('TWIGGY_WEATHER', 'open-meteo');
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    try {
      fetchMock.mockResolvedValueOnce(Response.json({ current: { temperature_2m: 21, weather_code: 61 } }))
        .mockResolvedValueOnce(Response.json({ current: { temperature_2m: 34, weather_code: 0 } }))
        .mockResolvedValueOnce(Response.json({ current: { temperature_2m: 10, weather_code: 0 } }))
        .mockResolvedValueOnce(new Response(null, { status: 429 }));
      await expect(currentWeather('Hyderabad')).resolves.toEqual({ mood: 'rain', temperature: 21 });
      await expect(currentWeather('Pune')).resolves.toEqual({ mood: 'heat', temperature: 34 });
      await expect(currentWeather('Delhi')).resolves.toEqual({ mood: 'cold', temperature: 10 });
      await expect(currentWeather('Mumbai')).resolves.toBeNull();
      const [endpoint, init] = fetchMock.mock.calls[0];
      expect([...new URL(String(endpoint)).searchParams.keys()]).toEqual(['latitude', 'longitude', 'current']);
      expect(init).toMatchObject({ next: { revalidate: 900 } });
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });

});
