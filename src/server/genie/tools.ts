import { createMCPClient } from '@ai-sdk/mcp';
import type { ToolSet } from 'ai';
import type { Db } from '../db/client';
import { serveMcp } from '../mcp/http';
import type { CurrentUser } from '../services/auth';

/**
 * Connects a standard MCP client to the same server that external clients reach at /mcp. Only the
 * network hop is skipped: `fetch` hands each request straight to the handler, already authenticated.
 */
export function connectTwiggyMcp(db: Db, user: CurrentUser) {
  return createMCPClient({
    clientName: 'twiggy-genie',
    protocolVersionDiscovery: false,
    transport: {
      type: 'http',
      url: 'http://twiggy.internal/mcp',
      fetch: (input, init) => serveMcp(new Request(input, init), db, user),
    },
  });
}

const CONSENT_REQUIRED = {
  isError: true,
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        error: {
          code: 'USER_CONSENT_REQUIRED',
          message:
            'Nothing was ordered. The user has not said a plain yes to this exact preview. Make ' +
            'sure a current preview is on screen, ask them to confirm, then end your turn.',
        },
      }),
    },
  ],
};

/**
 * Lets place_order through only for the confirmation the user has just approved. The server
 * cannot tell whether an id was ever shown to a person, so Genie enforces that half of the rule.
 */
export function requireConsent(tools: ToolSet, approvedConfirmation: string | null): ToolSet {
  const placeOrder = tools.place_order;
  if (!placeOrder?.execute) throw new Error('The MCP server does not expose place_order');
  const { execute } = placeOrder;
  return {
    ...tools,
    place_order: {
      ...placeOrder,
      execute: (input: { confirmation_id: string }, options) =>
        approvedConfirmation !== null && input.confirmation_id === approvedConfirmation
          ? execute(input, options)
          : CONSENT_REQUIRED,
    },
  };
}
