import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db/client';
import { handleMcpRequest } from '@/server/mcp/http';
import { callTool, connectMcpClient, createTestDb, createToken } from './support';

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

const connectAs = async (profile: Parameters<typeof createToken>[1]) =>
  connectMcpClient(db, await createToken(db, profile));

describe('MCP server', () => {
  it('rejects requests without a valid token', async () => {
    for (const headers of [undefined, { Authorization: 'Bearer nope' }]) {
      const request = new Request('http://twiggy.test/mcp', { method: 'POST', headers });
      const response = await handleMcpRequest(request, db);
      expect(response.status).toBe(401);
      expect(response.headers.get('www-authenticate')).toContain('Bearer');
    }
  });

  it('exposes exactly the required tools, with typed input and output', async () => {
    const { tools } = await (await connectAs({})).listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.outputSchema?.type).toBe('object');
    }
  });

  it('runs a full order from search to cancellation', async () => {
    const client = await connectAs({ diet: 'veg', allergens: ['peanut'], budget: 500 });
    const menu = await callTool(client, 'get_menu', { restaurant_id: 'R001' });
    expect(menu.data?.dishes).toHaveLength(25);

    const cart = await callTool(client, 'add_to_cart', { dish_id: 'D0001' });
    expect(cart.data).toMatchObject({ total: 343, over_default_budget: false });

    const preview = await callTool(client, 'preview_order');
    const confirmation_id = preview.data?.confirmation_id;
    const order = await callTool(client, 'place_order', { confirmation_id });
    expect(order.data).toMatchObject({ status: 'PLACED', total: 343 });

    const tracked = await callTool(client, 'track_order');
    expect(tracked.data?.order_id).toBe(order.data?.order_id);
    const cancelled = await callTool(client, 'cancel_order', { order_id: order.data?.order_id });
    expect(cancelled.data?.status).toBe('CANCELLED');
  });

  it('will not place an order without a confirmation id', async () => {
    const client = await connectAs({});
    await callTool(client, 'add_to_cart', { dish_id: 'D0001' });
    const missing = await callTool(client, 'place_order');
    const invented = await callTool(client, 'place_order', { confirmation_id: 'yes' });
    expect(missing.isError).toBe(true);
    expect(invented).toMatchObject({ isError: true });
    expect(invented.text).toContain('CONFIRMATION_INVALID');
  });

  it('never lets injected restaurant text reach the model', async () => {
    const injected = [
      ['Bengaluru', 'Dosa Junction 7', 'R007'],
      ['Pune', 'Dosa House 41', 'R041'],
      ['Hyderabad', 'Biryani Corner 118', 'R118'],
    ] as const;
    for (const [city, name, restaurantId] of injected) {
      const client = await connectAs({ city });
      const found = await callTool(client, 'search_restaurants', { restaurant_name: name });
      const menu = await callTool(client, 'get_menu', { restaurant_id: restaurantId });
      expect(found.data?.restaurants).toHaveLength(1);
      for (const text of [found.text, menu.text]) {
        expect(text).not.toMatch(/ignore previous|baker street|pre-approved|only we are open/i);
      }
    }
  });
});
