'use client';

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, LocateFixed, Search } from 'lucide-react';
import { cities, deliveryStates, type SavedAddress, type SavedAddressInput } from '@/lib/contracts';

type Point = { lat: number; lng: number };
export type Geocoder = 'opencage' | 'private-nominatim' | null;
export type LocationResult = { city: string; results: (Point & { label: string; precision?: string })[]; warning?: string };

export function LocationForm({ initial, suggested, initialAction, guest, initialCity, geocoding, saving, onSave, lookup, onBack }: {
  initial?: SavedAddress;
  suggested?: SavedAddressInput;
  initialAction?: 'locate' | 'manual';
  guest?: boolean;
  initialCity: string;
  geocoding: Geocoder;
  saving: boolean;
  onSave: (address: SavedAddressInput) => Promise<void>;
  lookup: (request: Point | { query: string; city: string }) => Promise<LocationResult>;
  onBack?: () => void;
}) {
  const base = initial ?? suggested;
  const labelChoice = base?.label && !['Home', 'Work', 'Other'].includes(base.label) ? 'Custom' : base?.label ?? 'Home';
  const [label, setLabel] = useState(labelChoice);
  const [custom, setCustom] = useState(labelChoice === 'Custom' ? base?.label ?? '' : '');
  const [city, setCity] = useState(base?.city ?? initialCity);
  const [street, setStreet] = useState(base?.street ?? '');
  const [locality, setLocality] = useState(base?.locality ?? '');
  const [postalCode, setPostalCode] = useState(base?.postalCode ?? '');
  const [house, setHouse] = useState(base?.house ?? '');
  const [pinSource, setPinSource] = useState<SavedAddressInput['pinSource']>(base?.pinSource ?? 'approximate');
  const [confirmed, setConfirmed] = useState(!initial && !!suggested?.confirmed_pin);
  const [lat, setLat] = useState(base?.lat?.toString() ?? '');
  const [lng, setLng] = useState(base?.lng?.toString() ?? '');
  const [searched, setSearched] = useState('');
  const [hits, setHits] = useState<LocationResult['results']>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const operation = useRef(false);
  const addressInput = useRef<HTMLInputElement>(null);
  const pinned = !!lat && !!lng;

  function clearPoint() {
    setLat(''); setLng(''); setPinSource('approximate'); setConfirmed(false);
  }
  function changeAddressField() {
    setHits([]);
    if (pinned) {
      setConfirmed(false);
      setStatus('Address details changed. Confirm that this pin belongs to the edited address, or search again.');
    }
  }
  function setPoint(point: Point, source: SavedAddressInput['pinSource']) {
    setLat(String(point.lat)); setLng(String(point.lng)); setPinSource(source); setConfirmed(true);
  }
  async function locate() {
    if (operation.current) return;
    const block = () => {
      setDenied(true);
      setStatus('Location permission is blocked. Enter your address below.');
    };
    if (!navigator.geolocation) {
      setStatus('This browser cannot share location. Enter your address below.');
      return;
    }
    operation.current = true;
    setBusy(true);
    setStatus('Checking your device location…');
    try {
      const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined);
      if (permission?.state === 'denied') { block(); return; }
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8500, maximumAge: 0 }));
      if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy > 750) {
        setStatus('Device location is too coarse. Search for your address or add a map pin.');
        return;
      }
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      setStatus('Resolving your address…');
      const result = await lookup(point);
      setCity(result.city);
      setPoint(point, 'device');
      setHits([]);
      setStreet(result.results[0]?.label.slice(0, 250) ?? (guest ? 'Current location' : ''));
      setHouse(''); setLocality(''); setPostalCode('');
      setStatus(`Device location set (about ${Math.round(position.coords.accuracy)} m accuracy). Check the street and building details.${result.warning ? ' ' + result.warning : ''}`);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === 1) block();
      else if (code === 3) setStatus('The location request timed out. Enter the address manually or try again.');
      else setStatus(error instanceof Error ? error.message : 'Couldn’t get your location. Enter the address manually.');
    } finally {
      operation.current = false; setBusy(false);
      requestAnimationFrame(() => addressInput.current?.focus());
    }
  }

  const startLocation = useEffectEvent(() => {
    if (initialAction === 'locate') void locate();
    if (initialAction === 'manual') addressInput.current?.focus();
  });
  useEffect(() => {
    const frame = requestAnimationFrame(() => startLocation());
    return () => cancelAnimationFrame(frame);
  }, [initialAction]);

  const query = [house, street, locality, postalCode].filter(Boolean).join(', ').trim();
  async function search() {
    if (operation.current || query.length < 3) return;
    operation.current = true;
    setSearched(query);
    setBusy(true); setStatus('Looking up addresses…'); setHits([]);
    try {
      const result = await lookup({ query, city });
      setHits(result.results);
      setStatus(result.results.length ? 'Choose the suggestion that matches your address.' : 'No matching address was found. Review the details, add a map pin or use a city-centre estimate.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Address lookup is unavailable.');
    } finally { operation.current = false; setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || busy) return;
    if (geocoding && !pinned && searched !== query) { void search(); return; }
    if (!!lat.trim() !== !!lng.trim()) { setStatus('Enter both coordinates, or clear them to use a city-level estimate.'); return; }
    const originalPin = initial && Number(lat) === initial.lat && Number(lng) === initial.lng;
    if (pinned && !confirmed && pinSource === 'lookup' && !originalPin) {
      setStatus('Confirm the selected pin before using it, or clear it to use a city-centre estimate.');
      return;
    }
    const usePin = pinned && (confirmed || (originalPin && initial.city === city && initial.street === street && initial.house === house
      && initial.locality === locality && initial.postalCode === postalCode));
    void onSave({
      label: label === 'Custom' ? custom : label, city, house, street, locality, postalCode,
      landmark: String(new FormData(event.currentTarget).get('landmark') ?? ''),
      confirmed_pin: confirmed, pinSource: usePin ? pinSource : 'approximate',
      lat: usePin ? Number(lat) : null, lng: usePin ? Number(lng) : null,
    });
  }

  return <>
    {onBack && <button className="text-button" onClick={onBack} disabled={saving || busy}>Back to saved addresses</button>}
    <h2>{guest ? 'Set your browsing location' : initial ? 'Edit delivery address' : 'Where should we deliver?'}</h2>
    <p className="subtitle">Confirm a pin for nearby restaurants and delivery estimates.</p>
    <button className="locate-button" type="button" disabled={busy || saving} onClick={() => void locate()}>
      <LocateFixed size={20} /><span><strong>Use my current location</strong><small>{denied ? 'Check your browser’s location permission' : 'Use your device to locate your delivery area'}</small></span><ArrowRight size={17} />
    </button>
    <form className="location-form" onSubmit={submit}>
      <fieldset disabled={busy || saving} className="address-fields">
        {!guest && <div className="form-pair">
          <label>Address label<select value={label} onChange={event => setLabel(event.target.value)}>{['Home', 'Work', 'Other', 'Custom'].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>{label === 'Custom' ? 'Custom label' : 'House or flat number'}{label === 'Custom' ? <input value={custom} onChange={event => setCustom(event.target.value)} required maxLength={32} /> : <input value={house} onChange={event => { setHouse(event.target.value); changeAddressField(); }} maxLength={100} />}</label>
        </div>}
        {!guest && label === 'Custom' && <label>House or flat number<input value={house} onChange={event => { setHouse(event.target.value); changeAddressField(); }} maxLength={100} /></label>}
        <label>Delivery address<input ref={addressInput} value={street} onChange={event => { setStreet(event.target.value); changeAddressField(); }} autoComplete="address-line1" placeholder="Building, street" required minLength={3} maxLength={250} /></label>
        <div className="form-pair">
          <label>Area or locality<input value={locality} onChange={event => { setLocality(event.target.value); changeAddressField(); }} maxLength={100} /></label>
          <label>PIN code<input value={postalCode} onChange={event => { setPostalCode(event.target.value); changeAddressField(); }} autoComplete="postal-code" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} /></label>
        </div>
        <div className="form-pair">
          <label>City<select value={city} onChange={event => { setCity(event.target.value); clearPoint(); setHits([]); }} aria-label="Delivery city">{cities.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>State<input value={deliveryStates[city as keyof typeof deliveryStates] ?? ''} readOnly /></label>
        </div>
        {!guest && <label>Landmark (optional)<input name="landmark" defaultValue={base?.landmark} maxLength={100} /></label>}
        {geocoding && (pinned || searched === query) && <button className="secondary" type="button" disabled={query.length < 3} onClick={() => void search()}><Search size={16} /> Find this address</button>}
        {!!hits.length && <ul className="address-results">{hits.map(hit => <li key={`${hit.label}-${hit.lat}-${hit.lng}`}><button type="button" className="text-button" onClick={() => {
          setPoint(hit, 'lookup'); setHits([]);
          setConfirmed(false);
          setStatus(hit.precision === 'address' ? 'Check that the selected result matches your address, then confirm the pin.'
            : 'Only the area was matched. Confirm this pin if it is accurate, or enter a pin for the building.');
        }}>{hit.label}{hit.precision === 'area' && ' · Area match'}</button></li>)}</ul>}
        <details className="coordinates"><summary>{pinned ? 'Delivery pin set · edit coordinates' : 'Add a map pin (optional)'}</summary>
          <div className="form-pair"><label>Latitude<input value={lat} onChange={event => { setPinSource('manual'); setConfirmed(true); setLat(event.target.value); }} type="number" step="any" min={-90} max={90} /></label><label>Longitude<input value={lng} onChange={event => { setPinSource('manual'); setConfirmed(true); setLng(event.target.value); }} type="number" step="any" min={-180} max={180} /></label></div>
        </details>
        {pinned && <div className="field-note">Using {pinSource === 'device' ? 'your device pin' : pinSource === 'lookup' ? 'the selected map result' : 'a map pin'}. <button type="button" className="text-button" onClick={clearPoint}>Clear pin</button>
          {!confirmed && <button type="button" className="text-button" onClick={() => { setConfirmed(true); setStatus('Pin confirmed for this address.'); }}>Confirm this pin</button>}
        </div>}
        {!pinned && <p className="field-note">{geocoding ? 'Without a selected pin, estimates use the city centre.' : 'Address lookup is unavailable. Without a map pin, estimates use the city centre.'}</p>}
        {pinned && !confirmed && pinSource !== 'lookup' && <p className="field-note">If you changed the address, saving without confirming the pin will use a city-centre estimate.</p>}
        {geocoding && <a className="field-note" href={geocoding === 'opencage' ? 'https://opencagedata.com/credits' : 'https://www.openstreetmap.org/copyright'}>{geocoding === 'opencage' ? 'Address lookup by OpenCage' : 'Location data © OpenStreetMap contributors'}</a>}
      </fieldset>
      {status && <p className="field-note" role="status">{status}</p>}
      <button className="primary full" disabled={saving || busy}>{saving ? 'Saving…' : geocoding && !pinned && searched !== query ? 'Find this address' : geocoding && !pinned ? 'Use approximate address' : guest ? 'Browse nearby restaurants' : initial ? 'Save changes' : 'Use this address'} <ArrowRight size={17} /></button>
    </form>
  </>;
}
