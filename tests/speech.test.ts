import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { spokenReply } from '@/lib/speech';

const replyWith = (text: string, previewTotal?: number): UIMessage => ({
  id: 'reply',
  role: 'assistant',
  parts: [
    ...(previewTotal === undefined
      ? []
      : [
          {
            type: 'dynamic-tool' as const,
            toolName: 'preview_order',
            toolCallId: 'call',
            state: 'output-available' as const,
            input: {},
            output: { structuredContent: { confirmation_id: 'cnf_1', total: previewTotal } },
          },
        ]),
    { type: 'text', text },
  ],
});

describe('spokenReply', () => {
  it('reads prices and lists as words', () => {
    expect(spokenReply(replyWith('Try these:\n\n- **Dal Fry**, ₹1,249\n- Naan, ₹40'))).toEqual({
      language: 'en-IN',
      sentences: ['Try these:', 'Dal Fry, 1249 rupees', 'Naan, 40 rupees'],
    });
  });

  it('uses the Hindi voice for Devanagari', () => {
    expect(spokenReply(replyWith('दाल ₹200 की है'))).toEqual({
      language: 'hi-IN',
      sentences: ['दाल 200 रुपये की है'],
    });
  });

  it('separates sentences, but not list numbers or ratings', () => {
    expect(spokenReply(replyWith('Rated 4.5. Want it?\n1. Naan'))?.sentences).toEqual([
      'Rated 4.5. Want it?',
      '1. Naan',
    ]);
    expect(spokenReply(replyWith('यह तीखा है। मंगाऊँ? हाँ या नहीं'))?.sentences).toEqual([
      'यह तीखा है।',
      'मंगाऊँ?',
      'हाँ या नहीं',
    ]);
  });

  it('speaks the total from the server when the model asks for a yes without it', () => {
    expect(spokenReply(replyWith('Shall I order it?', 343))?.sentences).toEqual([
      'Shall I order it?',
      'The bill comes to 343 rupees.',
    ]);
    expect(spokenReply(replyWith('That is ₹343. Shall I order it?', 343))?.sentences).toEqual([
      'That is 343 rupees.',
      'Shall I order it?',
    ]);
  });

  it('stays silent when there is nothing to read', () => {
    expect(spokenReply(replyWith('  '))).toBeNull();
  });
});
