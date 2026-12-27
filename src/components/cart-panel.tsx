import { formatRupees } from '@/lib/format';
import { useGenie } from './genie-provider';

/** `onLeave` runs when a button here moves the user back to the chat. */
export function CartPanel({ onLeave }: { onLeave?: () => void }) {
  const { busy, send, cart: liveCart } = useGenie();
  const { data: cart, error, setQuantity } = liveCart;
  const { restaurant, items } = cart;

  /** Only asks for the bill. Placing the order still needs a yes in the chat. */
  function askForBill() {
    onLeave?.();
    send('Show me the bill for my cart');
  }

  return (
    <section aria-label="Your cart" className="text-ink">
      <h2 className="heading mb-4 text-2xl text-white">Your cart</h2>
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
                    disabled={busy}
                    onClick={() => setQuantity(item.dish_id, item.quantity - 1)}
                  />
                  <span className="min-w-4 text-center">{item.quantity}</span>
                  <QuantityButton
                    label={`One more ${item.name}`}
                    symbol="+"
                    disabled={busy}
                    onClick={() => setQuantity(item.dish_id, item.quantity + 1)}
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
          <button type="button" className="button mt-4 w-full" disabled={busy} onClick={askForBill}>
            Review the bill
          </button>
        </div>
      ) : (
        <p className="max-w-56 text-lg text-white/85">
          Your leaf is empty. Dishes land here as Genie adds them.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-paper px-3 py-2 text-chilli">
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
      className="size-8 rounded-md border border-steel-line leading-none text-ink hover:border-leaf disabled:opacity-50"
    >
      {symbol}
    </button>
  );
}
