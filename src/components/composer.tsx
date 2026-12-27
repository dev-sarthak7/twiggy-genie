import { type FormEvent, useState } from 'react';
import { SPEECH_LANGUAGES, type SpeechLanguage } from '@/lib/speech';
import { useGenie } from './genie-provider';
import { MicrophoneIcon, StopIcon } from './icons';
import { useDictation } from './use-voice';

export function Composer() {
  const { busy, send, draft, setDraft, readAloud, onStartListening } = useGenie();
  const [language, setLanguage] = useState<SpeechLanguage>('en-IN');
  // Spoken words are sent exactly like typed ones, so the server's consent check covers both.
  const dictation = useDictation(language, send);
  const { listening } = dictation;

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy || listening) return;
    send(message);
    setDraft('');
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
      <form
        onSubmit={submit}
        className={`flex items-center gap-1.5 rounded-xl border bg-paper p-1.5 has-[input:focus-visible]:border-leaf has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-leaf-tint ${
          listening ? 'border-turmeric bg-turmeric-tint' : 'border-ink-soft/50'
        }`}
      >
        <input
          aria-label="Message Genie"
          className="min-w-0 flex-1 bg-transparent px-2.5 py-2 outline-none placeholder:text-ink-soft"
          placeholder={listening ? 'Listening' : 'What would you like to eat?'}
          value={listening ? dictation.heard : draft}
          readOnly={listening}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={1000}
          autoComplete="off"
        />
        {dictation.supported && (
          <button
            type="button"
            aria-label={listening ? 'Stop and send' : 'Speak to Genie'}
            title={listening ? 'Stop and send' : 'Speak to Genie'}
            className={`shrink-0 rounded-md p-2 disabled:opacity-50 ${
              listening
                ? 'bg-turmeric text-black motion-safe:animate-pulse'
                : 'text-leaf hover:bg-leaf-tint'
            }`}
            disabled={busy}
            onClick={toggleListening}
          >
            {listening ? <StopIcon /> : <MicrophoneIcon />}
          </button>
        )}
        <button type="submit" className="button py-2" disabled={busy || listening || !draft.trim()}>
          Send
        </button>
      </form>
      {(dictation.supported || readAloud) && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-base text-ink-soft">
          {dictation.supported && (
            <label className="flex items-center gap-2">
              Speak in
              <select
                className="rounded-md border border-steel-line bg-paper px-2 py-0.5 text-ink"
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
