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
      text: 'Try these:\nDal Fry, 1249 rupees\nNaan, 40 rupees',
    });
  });

  it('uses the Hindi voice for Devanagari', () => {
    expect(spokenReply(replyWith('दाल ₹200 की है'))).toEqual({
      language: 'hi-IN',
      text: 'दाल 200 रुपये की है',
    });
  });

  it('speaks the total from the server when the model asks for a yes without it', () => {
    expect(spokenReply(replyWith('Shall I order it?', 343))?.text).toBe(
      'Shall I order it?\nThe bill comes to 343 rupees.',
    );
    expect(spokenReply(replyWith('That is ₹343. Shall I order it?', 343))?.text).toBe(
      'That is 343 rupees. Shall I order it?',
    );
  });

  it('stays silent when there is nothing to read', () => {
    expect(spokenReply(replyWith('  '))).toBeNull();
  });
});
