'use client';

import { CartPanel } from './cart-panel';
import { CartSheet } from './cart-sheet';
import { Composer } from './composer';
import { useGenie } from './genie-provider';
import { Transcript } from './transcript';

/** The conversation, with the cart beside it when there is room and behind a button when not. */
export function ChatScreen() {
  const { problem, canRetry, retry } = useGenie();
  return (
    <div className="grid h-full grid-cols-1 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="grid min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_auto]">
        <h1 className="sr-only">Chat with Genie</h1>
        <Transcript />
        <div className="mx-auto w-full max-w-3xl space-y-3 px-4 pt-2 pb-3 sm:px-6 lg:pb-5">
          {problem && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-chilli">
                {problem}
              </p>
              {canRetry && (
                <button type="button" className="button-quiet" onClick={retry}>
                  Try again
                </button>
              )}
            </div>
          )}
          <CartSheet />
          <Composer />
        </div>
      </div>
      <aside className="leaf hidden overflow-y-auto p-6 xl:block">
        <CartPanel />
      </aside>
    </div>
  );
}
