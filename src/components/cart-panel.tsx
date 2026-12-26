import { formatRupees } from '@/lib/format';
import type { CartOutput } from '@/server/contracts';

interface CartPanelProps {
  cart: CartOutput;
  error: string | null;
  disabled: boolean;
  onSetQuantity: (dishId: string, quantity: number) => void;
}

export function CartPanel({ cart, error, disabled, onSetQuantity }: CartPanelProps) {
  const { restaurant, items } = cart;
  return (
    <section aria-label="Your cart" className="text-ink">
      <h2 className="mb-3 text-xl font-semibold text-white">Your cart</h2>
      {restaurant ? (
        <div className="bill px-5 pt-4">
          <p className="mb-2 text-lg font-semibold">{restaurant.name}</p>
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.dish_id} className="grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
                <span>{item.name}</span>
                <span className="text-right">{formatRupees(item.line_total)}</span>
                <span className="flex items-center gap-2 text-ink-soft">
                  <QuantityButton
                    label={`One fewer ${item.name}`}
                    symbol="−"
                    disabled={disabled}
                    onClick={() => onSetQuantity(item.dish_id, item.quantity - 1)}
                  />
                  <span className="min-w-4 text-center">{item.quantity}</span>
                  <QuantityButton
                    label={`One more ${item.name}`}
                    symbol="+"
                    disabled={disabled}
                    onClick={() => onSetQuantity(item.dish_id, item.quantity + 1)}
                  />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-dashed border-ink-soft pt-2 text-xl font-semibold tabular-nums">
            <span>Total</span>
            <span>{formatRupees(cart.total)}</span>
          </p>
          <p className="text-ink-soft">Arrives about {cart.eta_minutes} minutes after ordering</p>
          {cart.over_default_budget && cart.default_budget !== null && (
            <p className="mt-3 rounded-md bg-turmeric-tint px-3 py-2">
              Over your usual {formatRupees(cart.default_budget)}. Genie will ask you twice.
            </p>
          )}
          {cart.issues.map((issue) => (
            <p key={issue} className="mt-3 text-chilli">
              {issue}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-white/80">Empty for now. Dishes appear here as Genie adds them.</p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-white px-3 py-2 text-chilli">
          {error}
        </p>
      )}
    </section>
  );
}

interface QuantityButtonProps {
  label: string;
  symbol: string;
  disabled: boolean;
  onClick: () => void;
}

function QuantityButton({ label, symbol, disabled, onClick }: QuantityButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="size-7 rounded-md border border-steel-line leading-none text-ink hover:border-leaf disabled:opacity-50"
    >
      {symbol}
    </button>
  );
}
