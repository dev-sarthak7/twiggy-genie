import { type FormEvent, useState } from 'react';
import { SPEECH_LANGUAGES, type SpeechLanguage } from '@/lib/speech';
import { useDictation } from './use-voice';

interface ComposerProps {
  busy: boolean;
  onSend: (text: string) => void;
  /** Undefined when the browser cannot read text aloud. */
  readAloud?: { on: boolean; onChange: (on: boolean) => void };
  onStartListening: () => void;
}

export function Composer({ busy, onSend, readAloud, onStartListening }: ComposerProps) {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<SpeechLanguage>('en-IN');
  // Spoken words are sent exactly like typed ones, so the server's consent check covers both.
  const dictation = useDictation(language, onSend);
  const { listening } = dictation;

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy || listening) return;
    onSend(message);
    setText('');
  }

  function toggleListening() {
    if (listening) return dictation.stop();
    onStartListening();
    dictation.start();
  }

  return (
    <div className="space-y-2.5">
      {dictation.problem && (
        <p role="alert" className="text-chilli">
          {dictation.problem}
        </p>
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Message Genie"
          className="field min-w-0"
          placeholder={listening ? 'Listening' : 'Something spicy under ₹300'}
          value={listening ? dictation.heard : text}
          readOnly={listening}
          onChange={(event) => setText(event.target.value)}
          maxLength={1000}
          autoComplete="off"
        />
        {dictation.supported && (
          <button
            type="button"
            aria-label={listening ? 'Stop and send' : 'Speak to Genie'}
            title={listening ? 'Stop and send' : 'Speak to Genie'}
            className={`button-quiet shrink-0 ${listening ? 'border-turmeric bg-turmeric-tint motion-safe:animate-pulse' : ''}`}
            disabled={busy}
            onClick={toggleListening}
          >
            {listening ? <StopIcon /> : <MicrophoneIcon />}
          </button>
        )}
        <button type="submit" className="button" disabled={busy || listening || !text.trim()}>
          Send
        </button>
      </form>
      {(dictation.supported || readAloud) && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-ink-soft">
          {dictation.supported && (
            <label className="flex items-center gap-2">
              Speak in
              <select
                className="rounded-md border border-steel-line bg-white px-2 py-0.5 text-ink"
                value={language}
                disabled={listening}
                onChange={(event) => setLanguage(event.target.value as SpeechLanguage)}
              >
                {Object.entries(SPEECH_LANGUAGES).map(([tag, name]) => (
                  <option key={tag} value={tag}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {readAloud && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-leaf"
                checked={readAloud.on}
                onChange={(event) => readAloud.onChange(event.target.checked)}
              />
              Read replies aloud
            </label>
          )}
        </div>
      )}
    </div>
  );
}

function MicrophoneIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6 fill-none stroke-current stroke-2"
      strokeLinecap="round"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-current">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}
