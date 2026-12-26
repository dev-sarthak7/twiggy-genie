import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { bestGuess } from '@/lib/dish-words';
import type { SpeechLanguage } from '@/lib/speech';

// TypeScript's DOM library has the result types but not the recogniser, which is still prefixed.
interface Recogniser {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecogniserClass = new () => Recogniser;

function findRecogniser(): RecogniserClass | undefined {
  const { SpeechRecognition, webkitSpeechRecognition } = window as {
    SpeechRecognition?: RecogniserClass;
    webkitSpeechRecognition?: RecogniserClass;
  };
  return SpeechRecognition ?? webkitSpeechRecognition;
}

const neverChanges = () => () => {};

/** Browser features are unknown while rendering on the server, so start from "no". */
const useSupport = (isSupported: () => boolean) =>
  useSyncExternalStore(neverChanges, isSupported, () => false);

/** Dish names are often right in the second or third guess when the first is an English word. */
const GUESSES = 5;

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser’s site settings, or type.',
  'service-not-allowed': 'This browser does not allow speech recognition here. Type instead.',
  'audio-capture': 'No microphone was found. Connect one, or type instead.',
  'no-speech': 'Nothing was heard. Tap the microphone and speak again.',
  'language-not-supported': 'This browser cannot recognise that language. Choose the other one.',
  network: 'Speech recognition could not be reached. Check your connection, or type instead.',
};

/** Speech to text for one utterance at a time. `onHeard` gets the final words. */
export function useDictation(language: SpeechLanguage, onHeard: (text: string) => void) {
  const supported = useSupport(() => findRecogniser() !== undefined);
  const active = useRef<Recogniser | null>(null);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function start() {
    const RecogniserClass = findRecogniser();
    if (!RecogniserClass || active.current) return;
    const recogniser = new RecogniserClass();
    let transcript = '';
    let failed = false;

    recogniser.lang = language;
    recogniser.interimResults = true;
    recogniser.maxAlternatives = GUESSES;
    recogniser.onresult = ({ results }) => {
      transcript = Array.from(results, (result) =>
        bestGuess(Array.from(result, (guess) => guess.transcript)),
      ).join('');
      setHeard(transcript);
    };
    recogniser.onerror = ({ error }) => {
      failed = true;
      if (error !== 'aborted') setProblem(PROBLEMS[error] ?? 'That did not work. Type instead.');
    };
    // Always the last event, after a result, an error or a stop.
    recogniser.onend = () => {
      active.current = null;
      setListening(false);
      setHeard('');
      if (!failed && transcript.trim()) onHeard(transcript.trim());
    };

    active.current = recogniser;
    setProblem(null);
    setListening(true);
    recogniser.start();
  }

  /** Ends the recording early and sends what was heard so far. */
  const stop = () => active.current?.stop();

  return { supported, listening, heard, problem, start, stop };
}

/** Text to speech. Starting a new reading replaces the current one. */
export function useSpeaker() {
  const supported = useSupport(() => 'speechSynthesis' in window);

  const stop = useCallback(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  const speak = useCallback(
    (text: string, language: SpeechLanguage) => {
      if (!('speechSynthesis' in window)) return;
      stop();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language;
      // Android writes en_IN where other platforms write en-IN.
      const voices = window.speechSynthesis.getVoices();
      utterance.voice = voices.find(({ lang }) => lang.replace('_', '-') === language) ?? null;
      window.speechSynthesis.speak(utterance);
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  return { supported, speak, stop };
}
