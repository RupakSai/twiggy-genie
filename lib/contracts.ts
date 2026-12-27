import { z } from 'zod';

export const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const cuisines = ['South Indian', 'Chinese', 'Street Food', 'Healthy', 'North Indian', 'Seafood', 'Biryani', 'Desserts'];
export const vegModes = ['off', 'dishes', 'restaurants'] as const;
const cityAliases: Record<string, typeof cities[number]> = { bangalore: 'Bengaluru', bombay: 'Mumbai', 'new delhi': 'Delhi', madras: 'Chennai', poona: 'Pune', hyderabad: 'Hyderabad' };
const city = z.string().trim().toLowerCase().transform(value => cities.find(city => city.toLowerCase() === value) ?? cityAliases[value]).pipe(z.enum(cities));
export const coordinatePair = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const deliveryAddress = coordinatePair.partial().extend({
  city, address: z.string().trim().min(3).max(250), confirmed_pin: z.boolean().optional(),
  lat: coordinatePair.shape.lat.nullable().optional(), lng: coordinatePair.shape.lng.nullable().optional(),
}).refine(value => (value.lat == null) === (value.lng == null), 'Provide both coordinates or leave both empty.');
export const diets = ['veg', 'jain', 'egg', 'nonveg'] as const;
export const allergens = ['peanut', 'tree_nut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish'] as const;
export const diet = z.string().trim().toLowerCase().transform(value => ({
  vegetarian: 'veg', eggetarian: 'egg', nonvegetarian: 'nonveg', 'non-vegetarian': 'nonveg',
}[value] ?? value)).pipe(z.enum(diets));
export const allergy = z.string().trim().toLowerCase().transform(value => ({
  peanuts: 'peanut', 'tree nuts': 'tree_nut', 'tree nut': 'tree_nut', nuts: 'tree_nut', milk: 'dairy', eggs: 'egg',
}[value] ?? value)).pipe(z.enum(allergens));
export const allergyList = z.array(allergy).max(12).transform(values => [...new Set(values)]);
export const rupees = z.number().finite().positive().max(100_000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6);
export const paise = (value: number) => Math.round(value * 100);

export const evalProfile = z.object({
  city, diet, allergens: allergyList.default([]), budget: rupees.optional(),
}).strict();
export const profile = evalProfile.extend({
  city: city.optional(),
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().min(3).max(250).optional(),
  budget: rupees.nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
}).refine(value => (value.lat == null) === (value.lng == null), 'Provide both coordinates or leave both empty.');
const credentials = z.object({ email: z.email().max(254).toLowerCase(), password: z.string().min(10).max(128) });
export const register = credentials.extend({
  name: z.string().trim().min(1).max(80), city: z.enum(cities),
});
export const login = credentials;

export const constraints = z.object({
  diet: diet.optional(), allergens: allergyList.optional(),
  max_total: rupees.optional(), max_eta: z.number().int().min(1).max(240).optional(),
  pure_veg: z.boolean().optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
});
const text = z.string().trim().min(1).max(100);
const restaurantId = z.string().regex(/^R\d{3}$/);
const dishId = z.string().regex(/^D\d{4}$/);
const filters = constraints.extend({
  query: text.optional(), dish_query: text.optional(), cuisine: text.optional(), max_price: rupees.optional(),
  min_rating: z.number().min(0).max(5).optional(),
  limit: z.number().int().min(1).max(25).optional(),
});
export const contracts = {
  search_restaurants: { description: 'Search restaurants and matching dishes in the profile city. Returns open options by default. Prices and max_total are in rupees.', schema: filters.extend({ city: city.optional(), term: text.optional(), sort: z.enum(['recommended', 'distance', 'rating', 'price', 'eta']).optional(), open_only: z.boolean().optional() }).strict() },
  get_menu: { description: 'Get restaurant details and compatible dishes by restaurant_id. Supports the same dish filters as search.', schema: filters.extend({ restaurant_id: restaurantId, include_unavailable: z.boolean().optional() }).strict() },
  add_to_cart: { description: 'Add a positive quantity of a dish, or use operation set to update quantity or remove it with zero. Optional remove_dish_id atomically replaces another item. Strict constraints persist in the cart.', schema: constraints.extend({ dish_id: dishId, quantity: z.number().int().min(0).max(20).default(1), operation: z.enum(['add', 'set']).default('add'), remove_dish_id: dishId.optional() }).strict() },
  view_cart: { description: 'Show the current cart, totals, ordering restrictions and budget warning.', schema: z.object({}).strict() },
  preview_order: { description: 'Validate the exact current cart and issue a short-lived confirmation ID. Show the preview to the user before ordering.', schema: constraints.strict() },
  place_order: { description: 'Present the current preview and obtain an explicit affirmative customer confirmation before calling this tool. Send its confirmation_id once. Above ₹2,000 obtain a separate explicit acknowledgement and send high_value_acknowledged. A preview ID does not prove a person approved it.', schema: z.object({ confirmation_id: z.string().regex(/^[A-Za-z0-9_-]{43}$/), high_value_acknowledged: z.boolean().optional() }).strict() },
  track_order: { description: 'Track a specific order or the most recent order for the authenticated user.', schema: z.object({ order_id: z.uuid().optional() }).strict() },
  cancel_order: { description: 'Cancel an explicitly requested order before preparation starts. Omit order_id for the latest order.', schema: z.object({ order_id: z.uuid().optional() }).strict() },
};
export type ToolName = keyof typeof contracts;
export type Rules = z.infer<typeof constraints>;
export type Profile = z.infer<typeof profile>;
export type Filters = z.infer<typeof filters>;
export const toolNames = Object.keys(contracts) as ToolName[];

export const deliveryStates: Record<(typeof cities)[number], string> = {
  Bengaluru: 'Karnataka', Mumbai: 'Maharashtra', Delhi: 'Delhi', Hyderabad: 'Telangana', Chennai: 'Tamil Nadu', Pune: 'Maharashtra',
};
export const pinSources = ['approximate', 'device', 'lookup', 'manual', 'legacy'] as const;
const addressPart = z.string().trim().max(100).default('');
export const savedAddressInput = z.object({
  label: z.string().trim().min(1).max(32),
  house: addressPart,
  street: z.string().trim().min(3).max(250),
  locality: addressPart,
  city,
  postalCode: z.string().trim().regex(/^(?:[1-9]\d{5})?$/, 'Use a six-digit Indian PIN code.').default(''),
  landmark: addressPart,
  lat: coordinatePair.shape.lat.nullable(),
  lng: coordinatePair.shape.lng.nullable(),
  pinSource: z.enum(pinSources),
  confirmed_pin: z.boolean().optional(),
}).strict().refine(value => (value.lat === null) === (value.lng === null), 'Provide both coordinates or leave both empty.');
export type SavedAddressInput = z.input<typeof savedAddressInput>;
export type SavedAddress = Omit<z.output<typeof savedAddressInput>, 'confirmed_pin'> & { id: string; state: string; isDefault: boolean };
