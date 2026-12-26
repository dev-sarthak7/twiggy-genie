import { type FormEvent, useState } from 'react';

interface ComposerProps {
  busy: boolean;
  onSend: (text: string) => void;
}

export function Composer({ busy, onSend }: ComposerProps) {
  const [text, setText] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    onSend(message);
    setText('');
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        aria-label="Message Genie"
        className="field"
        placeholder="Something spicy under ₹300"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={1000}
        autoComplete="off"
      />
      <button type="submit" className="button" disabled={busy || !text.trim()}>
        Send
      </button>
    </form>
  );
}
