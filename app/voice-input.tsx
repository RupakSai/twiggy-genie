'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
export const voiceLanguageKey = 'twiggy-voice-language';
export const voiceLanguage = () => localStorage.getItem(voiceLanguageKey) === 'hi-IN' ? 'hi-IN' : 'en-IN';

export function VoiceInput({ locked, value, fill, onListening }: {
  locked: boolean; value: string; fill: (text: string) => void; onListening: (value: boolean) => void;
}) {
  const recognition = useRef<Recognition | null>(null);
  const latestDraft = useRef('');
  const [stage, setStage] = useState<'idle' | 'listening' | 'finishing'>('idle');
  const [error, setError] = useState('');
  useEffect(() => () => { recognition.current?.abort(); recognition.current = null; }, []);
  useEffect(() => {
    if (recognition.current && (locked || value !== latestDraft.current)) recognition.current.stop();
  }, [locked, value]);
  function toggle() {
    if (recognition.current) { setStage('finishing'); recognition.current.stop(); return; }
    const browser = window as SpeechWindow;
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    setError('');
    if (!Speech) { setError('Voice input is unavailable in this browser.'); return; }
    const session = new Speech();
    recognition.current = session;
    latestDraft.current = value;
    const original = value.trimEnd();
    let spoken = '';
    session.lang = voiceLanguage(); session.interimResults = true; session.continuous = false;
    session.onresult = event => {
      if (recognition.current !== session) return;
      spoken = Array.from(event.results).map(result => result[0].transcript.trim()).filter(Boolean).join(' ');
      latestDraft.current = [original, spoken].filter(Boolean).join(' ').slice(0, 1200);
      fill(latestDraft.current);
    };
    let failed = false;
    session.onerror = event => {
      if (recognition.current !== session) return;
      failed = true;
      setError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone access was denied. Check browser permissions.'
        : event.error === 'no-speech' ? 'No speech recognized. Try again or type.' : 'Voice recognition is temporarily unavailable.');
    };
    session.onend = () => {
      if (recognition.current !== session) return;
      recognition.current = null;
      setStage('idle'); onListening(false);
      if (!spoken && !failed) setError('No speech recognized. Try again or type.');
    };
    try { session.start(); setStage('listening'); onListening(true); }
    catch { recognition.current = null; setError('The microphone couldn’t start. Check browser permissions.'); }
  }
  return <div className="voice-input">
    <button className="voice-toggle" type="button" aria-label={stage === 'listening' ? 'Stop listening' : stage === 'finishing' ? 'Finishing voice input' : 'Voice input'}
      aria-pressed={stage !== 'idle'} disabled={stage === 'finishing' || (locked && stage === 'idle')} onClick={toggle}>
      {stage === 'idle' ? <Mic size={19} /> : <><span className="voice-wave" aria-hidden="true"><i /><i /><i /><i /></span><Square className="voice-stop" size={16} /></>}
    </button>
    {error && <small className="voice-error" role="status">{error}</small>}
  </div>;
}
