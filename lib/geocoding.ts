import { z } from 'zod';
import { cities, coordinatePair } from './contracts';
import { AppError } from './db';
import { nearestMarket } from './location';

export const addressLookup = z.union([
  z.object({ query: z.string().trim().min(3).max(600), city: z.enum(cities) }).strict(),
  coordinatePair.strict(),
]);
type Lookup = z.infer<typeof addressLookup>;

export function geocoder() {
  if (process.env.OPENCAGE_API_KEY) return 'opencage';
  if (process.env.GEOCODER_URL && process.env.GEOCODER_CONTACT) {
    const server = URL.parse(process.env.GEOCODER_URL);
    if (server && server.hostname !== 'nominatim.openstreetmap.org') return 'private-nominatim';
  }
  return null;
}

const openCageResult = z.object({
  results: z.array(z.object({ geometry: coordinatePair, formatted: z.string().max(600), confidence: z.number().min(0).max(10).optional(), components: z.object({ _type: z.string().optional() }).optional() })),
});
const nominatimResult = z.array(z.object({
  lat: z.coerce.number(), lon: z.coerce.number(), display_name: z.string().max(600), addresstype: z.string().optional(),
}));

export async function lookupAddress(input: Lookup) {
  const forward = 'query' in input;
  const market = forward ? null : nearestMarket(input);
  if (market && market.distance > 45) {
    throw new AppError('LOCATION_CITY', 'This device is outside the supported delivery cities. Enter a delivery address manually.', 422);
  }
  const city = forward ? input.city : market!.city;
  const provider = geocoder();
  if (!provider) {
    if (forward) throw new AppError('NO_GEOCODER', 'Address lookup is unavailable. Enter your address and coordinates manually.', 503);
    return { city, results: [] };
  }

  let endpoint: URL;
  let headers: Record<string, string> | undefined;
  if (provider === 'opencage') {
    endpoint = new URL('https://api.opencagedata.com/geocode/v1/json');
    endpoint.search = new URLSearchParams({
      key: process.env.OPENCAGE_API_KEY!, q: forward ? `${input.query}, ${city}, India` : `${input.lat},${input.lng}`,
      no_annotations: '1', no_record: '1', limit: forward ? '4' : '1',
      ...(forward ? { countrycode: 'in' } : {}),
    }).toString();
  } else {
    endpoint = new URL(process.env.GEOCODER_URL!);
    endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + (forward ? '/search' : '/reverse');
    endpoint.search = new URLSearchParams({
      format: 'jsonv2', ...(forward ? { q: `${input.query}, ${city}, India`, countrycodes: 'in', limit: '4' }
        : { lat: String(input.lat), lon: String(input.lng), zoom: '16' }),
    }).toString();
    headers = { 'User-Agent': `TwiggyGenie/1.0 (${process.env.GEOCODER_CONTACT})` };
  }

  const response = await fetch(endpoint, {
    headers, signal: AbortSignal.timeout(5000), cache: 'no-store', redirect: 'error',
  }).catch(() => null);
  function lookupFailure() {
    if (response?.status === 429) return new AppError('ADDRESS_RATE_LIMIT', 'Address lookup is busy. Wait briefly or add a map pin.', 429);
    if (response?.status === 402) return new AppError('ADDRESS_QUOTA', 'Address lookup reached its provider limit. You can still add a map pin.', 503);
    return new AppError('ADDRESS_LOOKUP', 'Address lookup is unavailable. You can still enter the address and confirm a map pin.', 503);
  }
  const payload: unknown = response?.ok ? await response.json().catch(() => null) : null;
  const geocoded = provider === 'opencage' ? openCageResult.safeParse(payload)
    : nominatimResult.safeParse(Array.isArray(payload) ? payload : [payload]);
  if (!geocoded.success) {
    const error = lookupFailure();
    if (forward) throw error;
    return { city, results: [], warning: error.message };
  }
  const broadAreas = new Set(['country', 'state', 'county', 'state_district', 'city', 'municipality', 'postcode', 'postal_code']);
  const addressKinds = new Set(['building', 'house', 'address']);
  const rows = 'results' in geocoded.data
    ? geocoded.data.results.map(row => ({ ...row.geometry, label: row.formatted, kind: row.components?._type, confidence: row.confidence }))
    : geocoded.data.map(row => ({ lat: row.lat, lng: row.lon, label: row.display_name, kind: row.addresstype, confidence: undefined }));
  const results = rows.filter(row => {
    if (forward && row.kind && broadAreas.has(row.kind)) return false;
    const point = coordinatePair.safeParse(row);
    if (!point.success) return false;
    const nearest = nearestMarket(point.data);
    return nearest.city === city && nearest.distance <= 45;
  }).slice(0, 4).map(({ lat, lng, label, kind, confidence }) => ({
    lat, lng, label, precision: kind && addressKinds.has(kind) && (confidence === undefined || confidence >= 8) ? 'address' : 'area',
  }));
  return { city, results };
}
