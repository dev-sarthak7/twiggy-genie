import { useRef } from 'react';
import { formatRupees, plural } from '@/lib/format';
import { CartPanel } from './cart-panel';
import { useGenie } from './genie-provider';

/** The cart on screens too narrow for its own column: a summary bar that opens the whole cart. */
export function CartSheet() {
  const { cart } = useGenie();
  const dialog = useRef<HTMLDialogElement>(null);
  const count = cart.data.items.reduce((sum, item) => sum + item.quantity, 0);
  const close = () => dialog.current?.close();

  return (
    <div className="xl:hidden">
      {count > 0 && (
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 rounded-md bg-leaf-deep px-4 py-2.5 text-left text-white hover:brightness-125"
          onClick={() => dialog.current?.showModal()}
        >
          <span className="truncate">
            {plural(count, 'item')}, {formatRupees(cart.data.total)}
          </span>
          <span className="shrink-0 font-semibold">View cart</span>
        </button>
      )}
      <dialog
        ref={dialog}
        aria-label="Your cart"
        closedby="any"
        className="leaf mx-auto mt-auto max-h-[85dvh] w-full max-w-lg rounded-t-xl p-5 backdrop:bg-black/50 sm:mb-auto sm:rounded-xl"
      >
        <CartPanel onLeave={close} />
        <button type="button" className="button-quiet mt-5 w-full py-2.5" onClick={close}>
          Back to chat
        </button>
      </dialog>
    </div>
  );
}
