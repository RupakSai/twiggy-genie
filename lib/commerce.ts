import { isDeepStrictEqual } from 'node:util';
import type { Dish, Prisma, Restaurant, User } from '@prisma/client';
import { z } from 'zod';
import { AppError, db, errorDetails, rateLimit } from './db';
import { constraints, contracts, paise, type Filters, type Rules, type ToolName } from './contracts';
import { digest, newToken } from './auth';

import { cityCenters, deliveryRadius, distanceKm } from './location';

const indiaTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const maxQuantity = 20;
const highValue = 200_000;
const previewLifetime = 5 * 60_000;

export function serviceClock(now = new Date()) {
  const simulated = process.env.NODE_ENV !== 'production' && process.env.TWIGGY_SIMULATION_TIME;
  return simulated && /^([01]\d|2[0-3]):[0-5]\d$/.test(simulated) ? simulated : indiaTime.format(now);
}

export function isOpen(restaurant: Pick<Restaurant, 'enabled' | 'openHours'>, now = new Date()) {
  if (!restaurant.enabled) return false;
  const [start, end] = restaurant.openHours.split('-').map(minutes);
  const current = minutes(serviceClock(now));
  return start === end || (start < end ? current >= start && current < end : current >= start || current < end);
}

type Destination = Pick<User, 'lat' | 'lng' | 'city'>;
type CatalogueProfile = Destination & Pick<User, 'diet' | 'vegMode' | 'allergens'>;
function deliveryDistance(user: Destination, restaurant: Pick<Restaurant, 'lat' | 'lng'>) {
  const point = user.lat != null && user.lng != null ? { lat: user.lat, lng: user.lng } : cityCenters[user.city as keyof typeof cityCenters];
  return distanceKm(point, restaurant);
}

export function deliveryTime(user: Destination, restaurant: Pick<Restaurant, 'lat' | 'lng'>, prep: number) {
  return prep + Math.ceil(deliveryDistance(user, restaurant) * 1.25 / 25 * 60);
}

const dietPriority = ['nonveg', 'egg', 'veg', 'jain'];
export function mergeRules(current: Rules, requested: Rules): Rules {
  const diet = dietPriority.indexOf(requested.diet ?? '') > dietPriority.indexOf(current.diet ?? '') ? requested.diet : current.diet;
  const max_total = Math.min(current.max_total ?? Infinity, requested.max_total ?? Infinity);
  const max_eta = Math.min(current.max_eta ?? Infinity, requested.max_eta ?? Infinity);
  const min_spice = Math.max(current.min_spice ?? -Infinity, requested.min_spice ?? -Infinity);
  const max_spice = Math.min(current.max_spice ?? Infinity, requested.max_spice ?? Infinity);
  return {
    ...(diet ? { diet } : {}),
    ...(current.pure_veg || requested.pure_veg ? { pure_veg: true } : {}),
    ...(current.allergens?.length || requested.allergens?.length ? { allergens: [...new Set([...(current.allergens ?? []), ...(requested.allergens ?? [])])].sort() } : {}),
    ...(Number.isFinite(max_total) ? { max_total } : {}),
    ...(Number.isFinite(max_eta) ? { max_eta } : {}),
    ...(Number.isFinite(min_spice) ? { min_spice } : {}),
    ...(Number.isFinite(max_spice) ? { max_spice } : {}),
  };
}

function restriction(user: Pick<User, 'diet' | 'allergens'> & { vegMode?: string }, dish: Dish, rules: Rules) {
  const required = [user.diet, rules.diet, user.vegMode === 'dishes' || user.vegMode === 'restaurants' || rules.pure_veg ? 'veg' : undefined];
  if (required.some(value => (value === 'jain' && (!dish.jain || dish.diet !== 'veg'))
      || (value === 'veg' && dish.diet !== 'veg') || (value === 'egg' && dish.diet === 'nonveg'))) {
    return 'diet_conflict';
  }
  const allergies = [...user.allergens, ...(rules.allergens ?? [])];
  if (allergies.length && (!dish.allergyKnown || dish.allergens.some(allergen => allergies.includes(allergen)))) {
    return 'allergen_conflict';
  }
  if (dish.spice < (rules.min_spice ?? 0) || dish.spice > (rules.max_spice ?? 5)) {
    return 'spice_conflict';
  }
  return null;
}

export function incompatibility(user: Pick<User, 'diet' | 'allergens'> & { vegMode?: string }, dish: Dish, rules: Rules) {
  const reason = restriction(user, dish, rules);
  return reason ? {
    diet_conflict: 'This dish does not meet the dietary restrictions.',
    allergen_conflict: 'The dish conflicts with an allergen restriction or its allergen data is unavailable.',
    spice_conflict: 'This dish does not meet the requested spice level.',
  }[reason] : null;
}

function storedRules(user: User) {
  return constraints.parse(user.cartRules);
}

const normalized = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\b(?:dosai|dose|doss?a)\b/g, 'dosa').replace(/\b(?:biriyani|briyani)\b/g, 'biryani')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function matchesName(name: string, query?: string) {
  if (!query) return true;
  const words = normalized(name).split(' ');
  return normalized(query).split(' ').every(word => words.some(part => part === word || part + 's' === word || part === word + 's'
    || (word.length >= 3 && part.startsWith(word))));
}

function completeVegMenu(dishes: Pick<Dish, 'diet'>[]) {
  // The supplied catalog contains 25 menu entries per restaurant.
  return dishes.length === 25 && dishes.every(dish => dish.diet === 'veg');
}

type MenuDish = Dish & { restaurant: Restaurant };
function menuItem(user: CatalogueProfile, dish: MenuDish) {
  return {
    id: dish.id, name: dish.name, restaurant_id: dish.restaurantId, price: dish.price / 100,
    diet: dish.diet, jain_friendly: dish.jain, spice_level: dish.spice,
    allergens: dish.allergyKnown ? dish.allergens : null, rating: dish.rating,
    distance_km: Math.round(deliveryDistance(user, dish.restaurant) * 10) / 10,
    prep_minutes: dish.prep, eta_minutes: deliveryTime(user, dish.restaurant, dish.prep),
  };
}

function matchingDishes(user: CatalogueProfile, dishes: MenuDish[], filters: Filters) {
  const limit = Math.min(filters.max_price ?? Infinity, filters.max_total ?? Infinity);
  return dishes.filter(dish => matchesName(dish.name, filters.dish_query) && !incompatibility(user, dish, filters)
    && dish.price > 0 && dish.price / 100 <= limit
    && (filters.max_eta === undefined || deliveryTime(user, dish.restaurant, dish.prep) <= filters.max_eta))
    .map(dish => menuItem(user, dish));
}

function restaurantCard(user: CatalogueProfile, restaurant: Restaurant, pureVeg: boolean, eta: number | null, now: Date) {
  const km = deliveryDistance(user, restaurant);
  const open = isOpen(restaurant, now);
  return {
    id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine,
    rating: restaurant.rating, open, open_hours: restaurant.openHours, price_band: restaurant.priceBand,
    enabled: restaurant.enabled, pure_veg: pureVeg, serviceable: restaurant.city === user.city && km <= deliveryRadius(),
    distance_km: Math.round(km * 10) / 10, eta_minutes: eta,
    next_open_ist: restaurant.enabled && !open ? restaurant.openHours.split('-')[0] : null,
  };
}

export async function search(user: CatalogueProfile, input: z.infer<typeof contracts.search_restaurants.schema>) {
  const restaurants = await db.restaurant.findMany({
    where: { city: input.city ?? user.city },
    include: { dishes: { orderBy: [{ rating: 'desc' }, { id: 'asc' }] } },
  });
  const now = new Date();
  let withinRadius = 0;
  let nearby = 0;
  let openNearby = 0;
  let modeExcluded = 0;
  let eligibleRestaurants = 0;
  let nameMatches = 0;
  let matchingNearby = 0;
  let matchingOpen = 0;
  let eligibleOpen = 0;
  let cheapestOpen = Infinity;
  let fastestOpen = Infinity;
  let fastestWithinBudget = Infinity;
  let pricedOpen = 0;
  let etaOpen = 0;
  const excluded = { diet_conflict: 0, allergen_conflict: 0, spice_conflict: 0 };
  const closedMatches: string[] = [];
  const upcoming: string[] = [];
  const results = [];
  const priceLimit = Math.min(input.max_price ?? Infinity, input.max_total ?? Infinity);
  const etaLimit = input.max_eta ?? Infinity;
  for (const restaurant of restaurants) {
    const pureVeg = completeVegMenu(restaurant.dishes);
    const card = restaurantCard(user, restaurant, pureVeg, null, now);
    if (card.serviceable) withinRadius++;
    if (card.serviceable && card.enabled) {
      nearby++;
      if (card.open) openNearby++;
      if (card.next_open_ist) upcoming.push(card.next_open_ist);
      if (restaurant.dishes.some(dish => dish.price > 0 && !restriction({ ...user, vegMode: 'off' }, dish, {}))) eligibleRestaurants++;
      if ((user.vegMode === 'restaurants' || input.pure_veg) && !pureVeg) modeExcluded++;
    }
    if ((input.min_rating !== undefined && restaurant.rating < input.min_rating)
      || (input.cuisine && restaurant.cuisine.toLowerCase() !== input.cuisine.toLowerCase())
      || !matchesName(restaurant.name, input.query)) continue;
    const matchesRestaurant = !!input.term && matchesName(restaurant.name, input.term);
    const named = restaurant.dishes.filter(dish => matchesName(dish.name, input.dish_query)
      && (!input.term || matchesRestaurant || matchesName(dish.name, input.term)));
    nameMatches += named.length;
    if (!card.serviceable || ((user.vegMode === 'restaurants' || input.pure_veg) && !pureVeg)) continue;
    if (card.enabled) matchingNearby += named.length;
    const matches = [];
    for (const dish of named) {
      if (dish.price <= 0) continue;
      if (card.open) matchingOpen++;
      const blocked = restriction(user, dish, input);
      if (blocked) {
        if (card.open) excluded[blocked]++;
        continue;
      }
      const item = menuItem(user, { ...dish, restaurant });
      if (card.open) {
        cheapestOpen = Math.min(cheapestOpen, item.price);
        fastestOpen = Math.min(fastestOpen, item.eta_minutes);
        if (item.price <= priceLimit) {
          pricedOpen++;
          fastestWithinBudget = Math.min(fastestWithinBudget, item.eta_minutes);
        }
        if (item.eta_minutes <= etaLimit) etaOpen++;
      }
      if (item.price <= priceLimit && item.eta_minutes <= etaLimit) matches.push(item);
    }
    if (!matches.length) continue;
    if (card.open) eligibleOpen += matches.length;
    if (card.next_open_ist) closedMatches.push(card.next_open_ist);
    if (!card.open && input.open_only !== false) continue;
    if (input.sort === 'price') matches.sort((a, b) => a.price - b.price || b.rating - a.rating);
    if (input.sort === 'eta') matches.sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating);
    results.push({
      ...card, exact_distance: deliveryDistance(user, restaurant), dish_count: matches.length, dishes: matches.slice(0, 3),
      eta_minutes: Math.min(...matches.map(dish => dish.eta_minutes)),
      from_price: Math.min(...matches.map(dish => dish.price)),
    });
  }
  const order = input.sort;
  results.sort((a, b) => Number(b.open) - Number(a.open) || (
    order === 'distance' ? a.exact_distance - b.exact_distance : order === 'price' ? a.from_price - b.from_price
      : order === 'eta' ? a.eta_minutes - b.eta_minutes : order === 'rating' ? b.rating - a.rating
        : (input.term ? b.dish_count - a.dish_count : 0) || a.eta_minutes - b.eta_minutes || a.exact_distance - b.exact_distance
  ) || b.rating - a.rating || a.id.localeCompare(b.id));
  const clock = serviceClock(now);
  const until = (time: string) => (minutes(time) - minutes(clock) + 1440) % 1440;
  const firstOpening = (times: string[]) => times.sort((a, b) => until(a) - until(b))[0] ?? null;
  const next = firstOpening(closedMatches);
  const reason = eligibleOpen ? 'available'
    : !nearby ? (withinRadius ? 'restaurants_unavailable' : 'outside_service_area')
    : modeExcluded === nearby ? 'pure_vegetarian'
    : !nameMatches ? 'no_catalog_match'
    : next ? 'matching_restaurants_closed'
    : !openNearby ? 'restaurants_closed'
    : !matchingNearby || !matchingOpen ? 'dish_unavailable'
    : Number.isFinite(cheapestOpen) ? !pricedOpen ? 'budget_conflict' : !etaOpen ? 'eta_conflict' : 'price_or_eta'
    : excluded.allergen_conflict ? 'allergen_conflict'
    : excluded.spice_conflict ? 'spice_conflict'
    : 'diet_conflict';
  return {
    restaurants: results.slice(0, input.limit ?? 8).map(({ exact_distance: _, ...result }) => { void _; return result; }),
    currency: 'INR', applied_rules: constraints.parse(input),
    discovery: {
      city: user.city, radius_km: deliveryRadius(), approximate_location: user.lat === null || user.lng === null,
      time_ist: clock, city_restaurants: restaurants.length, within_radius: withinRadius, nearby, open_nearby: openNearby,
      dietary_eligible_restaurants: eligibleRestaurants, mode_excluded: modeExcluded, eligible_open: eligibleOpen,
      next_matching_open_ist: next, next_open_ist: firstOpening(upcoming), reason,
      cheapest_open_price: Number.isFinite(cheapestOpen) ? cheapestOpen : null,
      fastest_open_eta: Number.isFinite(fastestOpen) ? fastestOpen : null,
      fastest_within_budget_eta: Number.isFinite(fastestWithinBudget) ? fastestWithinBudget : null,
    },
  };
}

export async function menu(user: CatalogueProfile, input: z.infer<typeof contracts.get_menu.schema>) {
  const restaurant = await db.restaurant.findUnique({
    where: { id: input.restaurant_id }, include: { dishes: { orderBy: [{ rating: 'desc' }, { id: 'asc' }] } },
  });
  if (!restaurant) throw new AppError('RESTAURANT_NOT_FOUND', 'Restaurant not found.', 404);
  const pureVeg = completeVegMenu(restaurant.dishes);
  const matches = (user.vegMode === 'restaurants' || input.pure_veg) && !pureVeg ? []
    : matchingDishes(user, restaurant.dishes.map(dish => ({ ...dish, restaurant })), input);
  const card = restaurantCard(user, restaurant, pureVeg, matches.length ? Math.min(...matches.map(dish => dish.eta_minutes)) : null, new Date());
  return {
    restaurant: card,
    dishes: !card.serviceable || (!input.include_unavailable && !card.open) ? [] : matches.slice(0, input.limit ?? 25),
    currency: 'INR', applied_rules: constraints.parse(input),
  };
}

export async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  return tx.user.findUniqueOrThrow({ where: { id: userId } });
}

const cartRows = (tx: Prisma.TransactionClient, userId: string) => tx.cartItem.findMany({
  where: { userId }, include: { dish: { include: { restaurant: { include: { dishes: { select: { diet: true } } } } } } }, orderBy: { dishId: 'asc' },
});
type CartRows = Awaited<ReturnType<typeof cartRows>>;

function makeCart(user: User, rows: CartRows, rules: Rules) {
  const items = rows.map(({ dish, quantity }) => ({
    ...menuItem(user, dish), restaurant_name: dish.restaurant.name, quantity,
    line_total: dish.price * quantity / 100,
  }));
  const totalPaise = rows.reduce((total, row) => total + row.dish.price * row.quantity, 0);
  const eta = Math.max(0, ...items.map(item => item.eta_minutes));
  const problems = new Set<string>();
  for (const { dish, quantity } of rows) {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity || !Number.isSafeInteger(dish.price) || dish.price < 1) {
      problems.add('A cart item has an invalid quantity or price.');
    }
    if (dish.restaurant.city !== user.city) problems.add('The restaurant is outside your delivery city.');
    else if (deliveryDistance(user, dish.restaurant) > deliveryRadius()) problems.add('A restaurant in your cart is outside the delivery area.');
    if ((user.vegMode === 'restaurants' || rules.pure_veg) && !completeVegMenu(dish.restaurant.dishes)) problems.add('A restaurant in your cart has a mixed menu. Remove its items to continue in pure vegetarian mode.');
    if (!isOpen(dish.restaurant)) problems.add('A restaurant in your cart is closed.');
    const issue = incompatibility(user, dish, rules);
    if (issue) problems.add(issue);
  }
  if (rules.max_total !== undefined && totalPaise > paise(rules.max_total)) problems.add('The cart exceeds the strict total limit.');
  if (rules.max_eta !== undefined && eta > rules.max_eta) problems.add('The cart exceeds the delivery time limit.');
  return {
    items, total: totalPaise / 100, currency: 'INR', eta_minutes: eta, city: user.city, address: user.address,
    subtotal: totalPaise / 100,
    eta_uses_city_center: user.lat === null || user.lng === null, problems: [...problems], rules,
    above_default_budget: user.budget !== null && totalPaise > user.budget,
    high_value_acknowledgement_required: totalPaise > highValue,
  };
}

function ensureCart(cart: ReturnType<typeof makeCart>) {
  if (!cart.items.length) throw new AppError('EMPTY_CART', 'Add a dish before previewing an order.');
  if (cart.problems.length) throw new AppError('CART_RESTRICTION', cart.problems.join(' '), 409);
}

async function changeCart(userId: string, input: z.infer<typeof contracts.add_to_cart.schema>, trustedRules: Rules) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    const { dish_id: dishId, operation, quantity, remove_dish_id: removeId } = input;
    const rules = mergeRules(mergeRules(storedRules(user), trustedRules), input);
    const key = { userId_dishId: { userId, dishId } };
    const existing = await tx.cartItem.findUnique({ where: key });
    const next = operation === 'add' ? quantity + (existing?.quantity ?? 0) : quantity;
    if (next > maxQuantity || (operation === 'add' && quantity === 0) || removeId === dishId || (removeId && next === 0)) {
      throw new AppError('INVALID_QUANTITY', 'Use 1–20 items, or set quantity to zero to remove a dish.');
    }
    if (removeId) {
      const removed = await tx.cartItem.deleteMany({ where: { userId, dishId: removeId } });
      if (!removed.count) throw new AppError('DISH_NOT_IN_CART', 'The dish to replace is not in your cart.');
    }
    if (!next) {
      await tx.cartItem.deleteMany({ where: { userId, dishId } });
    } else {
      const dish = await tx.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
      if (!dish) throw new AppError('DISH_NOT_FOUND', 'Dish not found.', 404);
      await tx.cartItem.upsert({ where: key, create: { userId, dishId, quantity: next }, update: { quantity: next } });
    }
    const rows = await cartRows(tx, userId);
    const remainingRules = rows.length ? rules : {};
    const cart = makeCart(user, rows, remainingRules);
    const reducing = !removeId && operation === 'set' && next < (existing?.quantity ?? 0);
    if (next && !reducing) ensureCart(cart);
    await tx.user.update({ where: { id: userId }, data: { cartRules: remainingRules, cartRevision: { increment: 1 } } });
    return cart;
  });
}

// A composed meal is added as a unit, using the same checks as an individual cart edit.
export async function addMeal(userId: string, lines: { id: string; quantity: number }[], requested: Rules) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    if (await tx.cartItem.count({ where: { userId } })) {
      throw new AppError('MEAL_CART_NOT_EMPTY', 'Your cart already has items. Clear it before adding this meal.', 409);
    }
    if (!lines.length || lines.length > 20 || new Set(lines.map(line => line.id)).size !== lines.length) {
      throw new AppError('INVALID_MEAL', 'This meal cannot be added.', 400);
    }
    for (const line of lines) contracts.add_to_cart.schema.parse({ dish_id: line.id, quantity: line.quantity });
    const dishes = await tx.dish.count({ where: { id: { in: lines.map(line => line.id) } } });
    if (dishes !== lines.length) throw new AppError('DISH_NOT_FOUND', 'Part of this meal is no longer on the menu.', 409);
    await tx.cartItem.createMany({ data: lines.map(({ id, quantity }) => ({ userId, dishId: id, quantity })) });
    const rules = mergeRules(storedRules(user), requested);
    const cart = makeCart(user, await cartRows(tx, userId), rules);
    ensureCart(cart);
    await tx.user.update({ where: { id: userId }, data: { cartRules: rules, cartRevision: { increment: 1 } } });
    return cart;
  });
}

async function preview(userId: string, requested: Rules) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    if (user.email && !user.address) throw new AppError('DELIVERY_ADDRESS', 'Set a delivery address before reviewing your order.', 409);
    const rules = mergeRules(storedRules(user), requested);
    const snapshot = makeCart(user, await cartRows(tx, userId), rules);
    ensureCart(snapshot);
    const confirmation_id = newToken();
    const expiresAt = new Date(Date.now() + previewLifetime);
    await tx.confirmation.create({
      data: { id: digest(confirmation_id), userId, revision: user.cartRevision, snapshot, expiresAt },
    });
    return { ...snapshot, confirmation_id, expires_at: expiresAt.toISOString() };
  });
}

const lifecycle = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
export function orderStatus(placedAt: Date, eta: number, now = new Date()) {
  const elapsed = (now.getTime() - placedAt.getTime()) / 1000;
  const delivery = Math.max(75, eta * 60);
  const thresholds = [10, 30, Math.max(45, delivery * 0.65), delivery];
  return lifecycle[thresholds.filter(seconds => elapsed >= seconds).length];
}

export function orderView(order: { id: string; placedAt: Date; cancelledAt: Date | null; total: number; eta: number; snapshot: Prisma.JsonValue }) {
  return {
    order_id: order.id, status: order.cancelledAt ? 'CANCELLED' : orderStatus(order.placedAt, order.eta),
    placed_at: order.placedAt.toISOString(), total: order.total / 100, eta_minutes: order.eta, currency: 'INR',
    details: order.snapshot,
  };
}

async function validConfirmation(tx: Prisma.TransactionClient, user: { id: string; cartRevision: number }, id: string) {
  const confirmation = await tx.confirmation.findUnique({ where: { id: digest(id) } });
  if (!confirmation || confirmation.userId !== user.id || confirmation.used || confirmation.expiresAt <= new Date()
    || confirmation.revision !== user.cartRevision) {
    throw new AppError('INVALID_CONFIRMATION', 'This review is unavailable for the signed-in account or has expired. Check the linked account and request a fresh preview.', 409);
  }
  return confirmation;
}

export async function readOrderReview(userId: string, args: unknown) {
  const { confirmation_id } = contracts.place_order.schema.omit({ high_value_acknowledged: true }).parse(args);
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    const confirmation = await validConfirmation(tx, user, confirmation_id);
    const snapshot = z.record(z.string(), z.unknown()).parse(confirmation.snapshot);
    return { ...snapshot, confirmation_id, expires_at: confirmation.expiresAt.toISOString() };
  });
}

async function place(userId: string, input: z.infer<typeof contracts.place_order.schema>, trustedRules: Rules) {
  return db.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    if (user.email && !user.address) throw new AppError('DELIVERY_ADDRESS', 'Set a delivery address before placing your order.', 409);
    const confirmation = await validConfirmation(tx, user, input.confirmation_id);
    const rules = mergeRules(constraints.parse(z.object({ rules: z.unknown() }).parse(confirmation.snapshot).rules), mergeRules(storedRules(user), trustedRules));
    const snapshot = makeCart(user, await cartRows(tx, userId), rules);
    ensureCart(snapshot);
    // JSONB may reorder object keys. Compare the nested content structurally.
    if (!isDeepStrictEqual(snapshot, confirmation.snapshot)) {
      throw new AppError('CART_CHANGED', 'The cart details changed. Review a fresh order preview.', 409);
    }
    if (snapshot.high_value_acknowledgement_required && !input.high_value_acknowledged) {
      throw new AppError('HIGH_VALUE_ACK_REQUIRED', 'Confirm the additional acknowledgement for orders over ₹2,000.', 409);
    }
    const order = await tx.order.create({ data: { userId, snapshot, total: paise(snapshot.total), eta: snapshot.eta_minutes } });
    await tx.confirmation.update({ where: { id: confirmation.id }, data: { used: true } });
    await tx.cartItem.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { cartRules: {}, cartRevision: { increment: 1 } } });
    return orderView(order);
  });
}

async function getOrder(userId: string, orderId: string | undefined, cancel: boolean) {
  return db.$transaction(async tx => {
    if (cancel) await lockUser(tx, userId);
    const order = await tx.order.findFirst({ where: { userId, id: orderId }, orderBy: [{ placedAt: 'desc' }, { id: 'desc' }] });
    if (!order) throw new AppError('ORDER_NOT_FOUND', 'No matching order was found.', 404);
    if (!cancel || order.cancelledAt) return orderView(order);
    const now = new Date();
    if (!['PLACED', 'ACCEPTED'].includes(orderStatus(order.placedAt, order.eta, now))) {
      throw new AppError('CANNOT_CANCEL', 'Cancellation closes when preparation starts.', 409);
    }
    return orderView(await tx.order.update({ where: { id: order.id }, data: { cancelledAt: now } }));
  });
}

export const writeTools = new Set<ToolName>(['add_to_cart', 'preview_order', 'place_order', 'cancel_order']);

export async function runTool(userId: string, name: ToolName, args: unknown, trustedRules: Rules = {}) {
  if (writeTools.has(name)) await rateLimit('commerce-write', userId, 45, 60);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  switch (name) {
    case 'search_restaurants': {
      const input = contracts[name].schema.parse(args);
      return search(user, { ...input, ...mergeRules(trustedRules, input) });
    }
    case 'get_menu': {
      const input = contracts[name].schema.parse(args);
      return menu(user, { ...input, ...mergeRules(trustedRules, input) });
    }
    case 'add_to_cart': return changeCart(userId, contracts[name].schema.parse(args), trustedRules);
    case 'view_cart':
      contracts[name].schema.parse(args);
      return db.$transaction(async tx => {
        const current = await lockUser(tx, userId);
        return makeCart(current, await cartRows(tx, userId), storedRules(current));
      });
    case 'preview_order': return preview(userId, mergeRules(trustedRules, contracts[name].schema.parse(args)));
    case 'place_order': return place(userId, contracts[name].schema.parse(args), trustedRules);
    case 'track_order': return getOrder(userId, contracts[name].schema.parse(args).order_id, false);
    case 'cancel_order': return getOrder(userId, contracts[name].schema.parse(args).order_id, true);
  }
}

export async function toolResult(userId: string, name: ToolName, args: unknown, rules?: Rules) {
  try { return { ok: true as const, data: await runTool(userId, name, args, rules) }; }
  catch (error) {
    const { code, message, status } = errorDetails(error);
    return { ok: false as const, error: { code, message, status } };
  }
}
