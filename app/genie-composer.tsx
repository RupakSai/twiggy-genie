'use client';

import { useEffect, useState, type RefObject } from 'react';
import { ArrowUp, LoaderCircle } from 'lucide-react';

import { VoiceInput } from './voice-input';

export function Mark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" fill="none"><path d="M13 25h26M17 25c0-7 4.5-11 9-11s9 4 9 11M25 14v-3M13 31h23M10 20h5M9 25h3" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

const suggestions = [
  'Find something delicious under ₹300',
  'What can arrive in 25 minutes?',
  'Find me something spicy',
  'Help me choose dinner',
  'Show vegetarian food nearby',
  'Find something Jain-friendly',
];

export function GenieComposer({ value, onChange, onSend, input, locked, busy, floating, diet }: {
  value: string; onChange: (value: string) => void; onSend: () => void;
  input: RefObject<HTMLTextAreaElement | null>; locked: boolean; busy: boolean; floating: boolean; diet?: string;
}) {
  const [prompt, setPrompt] = useState(0);
  const [listening, setListening] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (focused || value || !floating || listening) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setInterval(() => {
      if (!motion.matches && !document.hidden) setPrompt(index => (index + 1) % suggestions.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [focused, value, floating, listening]);
  const offset = diet === 'jain' ? 5 : diet === 'veg' ? 4 : 0;
  return <form data-busy={busy} className={`composer ${floating ? 'floating-composer' : 'conversation-composer'}`} onSubmit={event => { event.preventDefault(); onSend(); }}>
    <label htmlFor="genie-message" className="composer-brand"><span className="composer-mark"><Mark /></span><strong>Genie</strong></label>
    <div className="composer-input">
      <textarea id="genie-message" ref={input} aria-label="Message Genie" value={value} maxLength={1200} rows={1}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSend(); } }} />
      {!value && <span key={floating ? (prompt + offset) % suggestions.length : 'chat'} className="rotating-placeholder" aria-hidden="true">
        {listening ? 'Listening…' : floating ? suggestions[(prompt + offset) % suggestions.length] : 'Ask Genie what to eat…'}
      </span>}
    </div>
    <VoiceInput locked={locked} value={value} fill={onChange} onListening={setListening} />
    <button className="send" aria-label="Send message" disabled={locked || !value.trim()}>
      {busy ? <LoaderCircle size={21} className="spinner" /> : <ArrowUp size={22} />}
    </button>
  </form>;
}
