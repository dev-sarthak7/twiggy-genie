import { userRoute } from '@/server/http/respond';
import { getOrder, watchOrder } from '@/server/services/orders';

/** Seconds. When the platform ends the stream, EventSource reconnects by itself. */
export const maxDuration = 60;

/** Server-sent events with the live state of one order. */
export const GET = userRoute<{ id: string }>(async ({ db, user, params }) => {
  // Fails with a normal 404 before the stream opens.
  await getOrder(db, user, params.id);
  const updates = watchOrder(db, user, params.id);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value: order, done } = await updates.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`data: ${JSON.stringify(order)}\n\n`));
    },
    async cancel() {
      await updates.return();
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' },
  });
});
