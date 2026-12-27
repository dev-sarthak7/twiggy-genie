import type { ReactNode } from 'react';
import type { PreviewOutput } from '@/server/contracts';
import { Bill } from './bill';

const SAMPLE: Pick<
  PreviewOutput,
  'restaurant' | 'items' | 'total' | 'eta_minutes' | 'delivery_address'
> = {
  restaurant: { restaurant_id: 'sample', name: 'Lunch for two' },
  items: [
    { dish_id: 'a', name: 'Masala Dosa', quantity: 2, unit_price: 120, line_total: 240 },
    { dish_id: 'b', name: 'Filter Coffee', quantity: 2, unit_price: 40, line_total: 80 },
  ],
  total: 320,
  eta_minutes: 28,
  delivery_address: '14 Church Street, Bengaluru',
};

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col leaf justify-center px-6 py-10 text-white lg:px-16">
        <div className="max-w-md lg:mx-auto">
          <p className="mb-4 text-lg font-semibold">Twiggy Genie</p>
          <p className="heading text-4xl/tight text-balance lg:text-5xl/tight">
            Say what you feel like eating.
          </p>
          <p className="mt-4 text-lg text-white/80">
            Genie finds it, checks it against your diet and allergies, and shows you the bill.
            Nothing is ordered until you say yes.
          </p>
          <div className="mt-10 hidden lg:block" aria-hidden="true">
            <p className="ml-auto w-fit rounded-xl rounded-br-sm bg-leaf px-4 text-on-leaf py-2.5">
              do dosa aur coffee, 350 ke andar
            </p>
            <div className="mt-5 max-w-sm text-ink">
              <Bill order={SAMPLE} />
            </div>
          </div>
        </div>
      </section>
      <section className="flex flex-col justify-center px-6 py-10 lg:px-16">
        <div className="w-full max-w-md lg:mx-auto">
          <h1 className="heading mb-6 text-2xl">{title}</h1>
          {children}
        </div>
      </section>
    </main>
  );
}
