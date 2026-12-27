import type { User } from '@prisma/client';
import { z } from 'zod';
import { db } from './db';
import { orderStatus } from './commerce';

const pastItems = z.object({ name: z.string(), id: z.string().regex(/^D\d{4}$/), quantity: z.number().int().min(1).max(20),
  restaurant_id: z.string(), restaurant_name: z.string(), spice_level: z.number().int().min(0).max(5) }).array().min(1);
export type PastItem = z.infer<typeof pastItems>[number];

export async function completedMeals(user: User, ignoreMemorySettings = false) {
  if (!user.personalizeFood && !ignoreMemorySettings) return [];
  const now = new Date();
  const orders = await db.order.findMany({ where: { userId: user.id, cancelledAt: null,
    placedAt: { lte: new Date(now.getTime() - 75_000), ...(!ignoreMemorySettings && user.foodMemorySince && { gt: user.foodMemorySince }) } },
    orderBy: [{ placedAt: 'desc' }, { id: 'desc' }], take: 60, select: { snapshot: true, placedAt: true, eta: true, total: true } });
  return orders.flatMap(order => {
    if (orderStatus(order.placedAt, order.eta, now) !== 'DELIVERED') return [];
    const items = z.object({ items: pastItems }).safeParse(order.snapshot);
    return items.success ? [{ items: items.data.items, total: order.total / 100 }] : [];
  });
}

export async function foodMemory(user: User) {
  const meals = await completedMeals(user);
  const restaurants = await db.restaurant.findMany({ where: { id: { in: [...new Set(meals.flatMap(meal => meal.items.map(item => item.restaurant_id)))] } },
    select: { id: true, cuisine: true } });
  const cuisines = new Map(restaurants.map(row => [row.id, row.cuisine]));
  const rank = (values: string[][]) => {
    const tally = new Map<string, number>();
    values.forEach((list, index) => new Set(list).forEach(label => tally.set(label, (tally.get(label) ?? 0) + (index < 5 ? 2 : 1))));
    return [...tally].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label]) => label);
  };
  const spend = meals.map(meal => meal.total).sort((a, b) => a - b);
  return { enabled: user.personalizeFood, count: meals.length,
    dishes: rank(meals.map(meal => meal.items.map(item => item.name))),
    restaurants: rank(meals.map(meal => meal.items.map(item => item.restaurant_name))),
    cuisines: rank(meals.map(meal => meal.items.flatMap(item => cuisines.get(item.restaurant_id) ?? []))),
    spice: rank(meals.map(meal => meal.items.map(item => String(item.spice_level))))[0] ?? null,
    spend: spend.length ? [spend[Math.floor((spend.length - 1) * .25)], spend[Math.ceil((spend.length - 1) * .75)]] : null,
    usual: [...meals].sort((a, b) => {
      const signature = (meal: typeof a) => JSON.stringify(meal.items.map(item => [item.id, item.quantity]).sort());
      const count = (meal: typeof a) => meals.filter(candidate => signature(candidate) === signature(meal)).length;
      return count(b) - count(a);
    })[0]?.items ?? [],
    recent: meals[0]?.items ?? [],
  };
}
