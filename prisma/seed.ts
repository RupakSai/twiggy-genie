import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { db } from '../lib/db';
import { allergens, cities, paise, rupees } from '../lib/contracts';

const id = z.string().regex(/^R\d{3}$/);
const rating = z.number().min(0).max(5);
const restaurant = z.object({
  id, name: z.string().min(1), city: z.enum(cities), cuisine: z.string(), description: z.string(),
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), rating,
  open_hours: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/),
  is_open: z.boolean(), price_band: z.number().int().min(1).max(4),
});
const dish = z.object({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: id, name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']), jain_friendly: z.boolean(), spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(allergens)).nullable().optional(), price: rupees,
  prep_minutes: z.number().int().positive(), rating,
});

async function seed() {
  const [restaurantFile, dishFile] = await Promise.all(['restaurants', 'dishes'].map(name => readFile(`twiggy_genie_v1/${name}.json`, 'utf8')));
  const restaurants = restaurant.array().parse(JSON.parse(restaurantFile));
  const dishes = dish.array().parse(JSON.parse(dishFile));
  const ids = new Set(restaurants.map(row => row.id));
  if (ids.size !== restaurants.length || new Set(dishes.map(row => row.id)).size !== dishes.length ||
      dishes.some(row => !ids.has(row.restaurant_id))) throw new Error('Duplicate catalog IDs or missing restaurant references.');
  const restaurantRows = restaurants.map(({ open_hours, is_open, price_band, ...row }) =>
    ({ ...row, openHours: open_hours, enabled: is_open, priceBand: price_band }));
  const dishRows = dishes.map(row => ({
    id: row.id, restaurantId: row.restaurant_id, name: row.name, diet: row.veg_type, jain: row.jain_friendly,
    spice: row.spice_level, allergens: row.allergens ?? [], allergyKnown: row.allergens != null,
    price: paise(row.price), prep: row.prep_minutes, rating: row.rating,
  }));
  await db.$transaction(async tx => {
    if (await tx.restaurant.count() === 0) {
      await tx.restaurant.createMany({ data: restaurantRows });
      await tx.dish.createMany({ data: dishRows });
      return;
    }
    for (const row of restaurantRows) {
      await tx.restaurant.upsert({ where: { id: row.id }, create: row, update: row });
    }
    for (const row of dishRows) {
      await tx.dish.upsert({ where: { id: row.id }, create: row, update: row });
    }
  }, { timeout: 60_000 });
  console.log(`Imported ${restaurants.length} restaurants and ${dishes.length} dishes.`);
}
seed().finally(() => db.$disconnect());
