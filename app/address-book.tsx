'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import type { SavedAddress, SavedAddressInput } from '@/lib/contracts';
import { LocationForm, type Geocoder, type LocationResult } from './location-form';

export type AddressAction = { op: 'save'; id?: string; input: SavedAddressInput; activate: boolean }
  | { op: 'select' | 'default' | 'delete'; id: string };

export function AddressBook({ activeId, city, geocoding, load, lookup, mutate, suggested, initialAction }: {
  activeId: string | null;
  suggested?: SavedAddressInput;
  initialAction?: 'locate' | 'manual';
  city: string;
  geocoding: Geocoder;
  load: (signal: AbortSignal) => Promise<SavedAddress[]>;
  lookup: (query: { lat: number; lng: number } | { query: string; city: string }) => Promise<LocationResult>;
  mutate: (action: AddressAction) => Promise<SavedAddress[]>;
}) {
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [editor, setEditor] = useState<SavedAddress | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SavedAddress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(records => {
      setAddresses(records);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Couldn’t load saved addresses.');
    });
    return () => controller.abort();
  }, [attempt, load]);

  function showEditor(value: typeof editor) { setError(''); setEditor(value); }
  async function submit(action: AddressAction) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true); setError('');
    try {
      const records = await mutate(action);
      setAddresses(records); setEditor(null); setDeleting(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Couldn’t update the address.');
    } finally { pending.current = false; setSaving(false); }
  }

  if (!addresses) return <><h2>Saved addresses</h2>{error
    ? <><p className="feedback error" role="alert">{error}</p><button className="secondary" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button></>
    : <p className="subtitle" role="status">Loading addresses…</p>}</>;

  if (editor || !addresses.length) return <>
    <LocationForm initial={editor && editor !== 'new' ? editor : undefined} initialCity={city} suggested={!editor ? suggested : undefined} initialAction={!editor ? initialAction : undefined} geocoding={geocoding} saving={saving}
      lookup={lookup} onBack={addresses.length ? () => showEditor(null) : undefined}
      onSave={input => submit({ op: 'save', input, id: editor && editor !== 'new' ? editor.id : undefined, activate: !editor || editor === 'new' || editor.id === activeId })} />
    {error && <p className="feedback error" role="alert">{error}</p>}
  </>;

  return <>
    <div className="location-symbol"><MapPin size={25} /></div>
    <h2>Saved addresses</h2>
    <p className="subtitle">Choose where to deliver. Changing the address checks delivery for your existing cart.</p>
    <ul className="saved-addresses">{addresses.map(address => <li key={address.id}>
      <div className="address-card-heading"><strong>{address.label}</strong>
        {address.id === activeId && <span><Check size={14} /> Active</span>}
        {address.isDefault && <span>Default</span>}
      </div>
      <p>{[address.house, address.street, address.locality, address.city, address.state, address.postalCode].filter(Boolean).join(', ')}</p>
      <small>{address.lat === null ? 'Approximate · city-centre estimates' : 'Map pin set · straight-line estimates'}</small>
      {deleting?.id === address.id ? <div className="saved-address-actions">
        <span>{address.id === activeId ? 'Remove this address? The next saved address will be used if available.' : 'Remove this saved address?'}</span>
        <button className="text-button" disabled={saving} onClick={() => { setDeleting(null); setError(''); }}>Keep</button>
        <button className="text-button" disabled={saving} onClick={() => void submit({ op: 'delete', id: address.id })}>Confirm removal</button>
      </div> : <div className="saved-address-actions">
        {address.id !== activeId && <button className="primary" disabled={saving} onClick={() => void submit({ op: 'select', id: address.id })}>Use {address.label}</button>}
        <button className="text-button" disabled={saving} onClick={() => showEditor(address)}>Edit {address.label}</button>
        {!address.isDefault && <button className="text-button" disabled={saving} onClick={() => void submit({ op: 'default', id: address.id })}>Set {address.label} as default</button>}
        <button className="text-button" disabled={saving} onClick={() => { setDeleting(address); setError(''); }}>Remove {address.label}</button>
      </div>}
    </li>)}</ul>
    <button className="secondary full" disabled={saving} onClick={() => showEditor('new')}><Plus size={16} /> Add address</button>
    {error && <p className="feedback error" role="alert">{error}</p>}
  </>;
}
