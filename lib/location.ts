import { cities } from './contracts';

type Point = { lat: number; lng: number };
// Mean coordinates of all twenty dataset restaurants in each city.
export const cityCenters: Record<(typeof cities)[number], Point> = {
  Bengaluru: { lat: 12.96801, lng: 77.58710 }, Mumbai: { lat: 19.05897, lng: 72.87822 },
  Delhi: { lat: 28.62248, lng: 77.21457 }, Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Chennai: { lat: 13.06893, lng: 80.27467 }, Pune: { lat: 18.51159, lng: 73.87447 },
};

export function distanceKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const arc = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, arc)));
}

export function nearestMarket(point: Point) {
  return cities.map(city => ({ city, distance: distanceKm(point, cityCenters[city]) }))
    .sort((a, b) => a.distance - b.distance)[0];
}

export function deliveryRadius() {
  const value = Number(process.env.DELIVERY_RADIUS_KM ?? 15);
  return Number.isFinite(value) && value >= 1 && value <= 40 ? value : 15;
}

export function pinForAddress(
  previous: { city: string; address: string; lat: number | null; lng: number | null },
  next: { city: string; address?: string; lat?: number | null; lng?: number | null; confirmed_pin?: boolean },
): { lat: number | null; lng: number | null } {
  const changed = previous.city !== next.city ||
    (next.address !== undefined && next.address.trim() !== previous.address.trim());
  if (next.lat === undefined && next.lng === undefined && !changed) {
    return { lat: previous.lat, lng: previous.lng };
  }
  if (changed && !next.confirmed_pin && next.lat === previous.lat && next.lng === previous.lng) {
    return { lat: null, lng: null };
  }
  return { lat: next.lat ?? null, lng: next.lng ?? null };
}
