'use client';

import Image from 'next/image';
import { useState } from 'react';

export type Dish = {
  id: string; name: string; restaurant_id: string; restaurant_name?: string; price: number; diet: string;
  jain_friendly: boolean; spice_level: number; allergens: string[] | null; eta_minutes: number; rating: number; distance_km?: number;
};

export const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const dishDiets: Record<string, string> = { veg: 'Veg', egg: 'Egg', nonveg: 'Non-veg' };

export const cuisinePhotos: Record<string, string> = {
  'South Indian': 'dosa', 'North Indian': 'paneer-curry', Biryani: 'veg-biryani', Chinese: 'veg-noodles',
  'Street Food': 'street-food', Healthy: 'quinoa', Desserts: 'gulab', Seafood: 'fish',
};

const dishPhotos: [RegExp, string][] = [
  [/peanut chikki/i, 'commons-chikki'],
  [/veg manchurian/i, 'commons-manchurian'],
  [/sprouts chaat/i, 'commons-sprouts'],
  [/veg thali \(coastal\)/i, 'commons-thali-coastal'], [/veg thali/i, 'commons-thali'],
  [/aloo paratha/i, 'paratha'], [/bhel puri/i, 'bhel'], [/chettinad chicken/i, 'chettinad'], [/chicken kathi/i, 'kathi'],
  [/chilli paneer/i, 'chilli-paneer'], [/dabeli/i, 'dabeli'], [/jeera rice/i, 'jeera-rice'], [/kung pao chicken/i, 'kung-pao'],
  [/lemon rice/i, 'lemon-rice'], [/millet khichdi/i, 'khichdi'], [/paneer tikka salad/i, 'paneer-salad'], [/pav bhaji/i, 'pav-bhaji'],
  [/rava upma/i, 'upma'], [/rogan josh/i, 'rogan-josh'], [/schezwan fried rice/i, 'schezwan'], [/vada pav/i, 'vada-pav'],
  [/dosa/i, 'dosa'], [/idli/i, 'idli'], [/medu vada/i, 'medu-vada'], [/rasmalai/i, 'commons-rasmalai'],
  [/chicken biryani/i, 'chicken-biryani'], [/mutton biryani/i, 'mutton-biryani'], [/egg biryani/i, 'egg-biryani'],
  [/(?:veg dum|paneer) biryani/i, 'veg-biryani'], [/egg fried rice/i, 'egg-rice'],
  [/hakka noodles/i, 'veg-noodles'], [/quinoa salad/i, 'quinoa'],
  [/(?:butter masala|kadai) paneer|paneer butter masala/i, 'paneer-curry'],
  [/grilled chicken/i, 'grilled-chicken'], [/butter chicken/i, 'butter-chicken'], [/fish fry/i, 'fish'],
  [/prawn curry/i, 'prawn'], [/crab masala/i, 'crab'], [/pani puri/i, 'street-food'],
  [/gulab jamun/i, 'gulab'], [/brownie/i, 'brownie'], [/fruit custard/i, 'custard'],
  [/chole bhature/i, 'chole'], [/dal makhani/i, 'dal'],
];

const dishAlternates: Record<string, string[]> = {
  dosa: ['commons-hyderabad-dosa'], idli: ['commons-idli'], 'medu-vada': ['commons-idli-plate'],
  'chicken-biryani': ['commons-chicken-biryani', 'commons-hyderabad-biryani'],
  'veg-biryani': ['commons-vegetable-biryani'], 'veg-noodles': ['commons-noodles'],
  quinoa: ['commons-quinoa'], 'paneer-curry': ['commons-paneer-butter'], 'vada-pav': ['commons-vada-pav'],
  fish: ['commons-fish-fry'], prawn: ['commons-prawn-curry'], crab: ['commons-crab-curry'],
  gulab: ['commons-gulab', 'commons-gulab-plate'], chole: ['commons-chole'], 'commons-rasmalai': ['commons-rasmalai-plate'],
};

function offset(id?: string) {
  return Number(id?.slice(1)) || 0;
}

export function dishPhoto(name: string, vegetarian = false, diet?: string, restaurantId?: string) {
  if (vegetarian && diet !== 'veg') return undefined;
  const photo = dishPhotos.find(([pattern]) => pattern.test(name))?.[1];
  const alternatives = /kadai paneer/i.test(name) ? undefined : photo ? dishAlternates[photo] : undefined;
  if (!alternatives || !restaurantId) return photo;
  const numericId = offset(restaurantId);
  // The imported IDs interleave cities. Mix in the row group to vary food photos within each city.
  const index = (numericId + Math.floor(numericId / 6)) % (alternatives.length + 1);
  return [photo, ...alternatives][index];
}

const cuisineAlternates: Record<string, string[]> = {
  'South Indian': ['dosa', 'commons-hyderabad-dosa', 'idli', 'commons-idli', 'medu-vada', 'commons-tiffin', 'upma', 'lemon-rice'],
  'North Indian': ['paneer-curry', 'commons-paneer-butter', 'chole', 'commons-chole', 'dal', 'paratha', 'jeera-rice'],
  Chinese: ['veg-noodles', 'commons-noodles', 'chilli-paneer', 'schezwan'],
  'Street Food': ['street-food', 'bhel', 'dabeli', 'vada-pav', 'commons-vada-pav', 'pav-bhaji'],
  Healthy: ['quinoa', 'commons-quinoa', 'paneer-salad', 'khichdi'],
  Biryani: ['veg-biryani', 'commons-vegetable-biryani'],
  Desserts: ['gulab', 'commons-gulab', 'commons-gulab-plate', 'custard', 'brownie', 'commons-rasmalai', 'commons-rasmalai-plate'],
  Seafood: ['fish', 'prawn', 'crab', 'commons-fish-fry', 'commons-prawn-curry', 'commons-crab-curry'],
};

export function restaurantArtwork(
  id: string, cuisine: string, dishes: Dish[], vegetarian: boolean, preferDishes: boolean, used?: Set<string>,
) {
  const exact = dishes.flatMap(dish => {
    const base = dishPhoto(dish.name, vegetarian, dish.diet);
    if (!base) return [];
    const alternates = dishAlternates[base] ?? [];
    return /kadai paneer/i.test(dish.name) ? [base] : [base, ...alternates];
  });
  const cuisineOptions = vegetarian && cuisine === 'Seafood' ? [] : cuisineAlternates[cuisine] ?? [];
  const nonVegBiryani = cuisine === 'Biryani' && !vegetarian
    ? ['chicken-biryani', 'mutton-biryani', 'egg-biryani', 'commons-hyderabad-biryani', 'commons-chicken-biryani'] : [];
  const related = [...new Set([...cuisineOptions, ...nonVegBiryani, ...exact])];
  const options = preferDishes && exact.length ? [...new Set(exact)] : related;
  if (!options.length) return undefined;
  const start = offset(id) % options.length;
  const rotated = [...options.slice(start), ...options.slice(0, start)];
  const photo = rotated.find(option => !used?.has(option)) ?? rotated[0];
  used?.add(photo);
  return photo;
}

export function FoodPhoto({ photo, className = '', sizes = '110px', early = false }: {
  photo?: string; className?: string; sizes?: string; early?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  if (!photo || failed === photo) return null;
  return <span className={`food-photo ${className}`} aria-hidden="true"><Image
    src={`/food/${photo}.webp`} alt="" fill sizes={sizes} loading={early ? 'eager' : 'lazy'} onError={() => setFailed(photo)}
  /></span>;
}
