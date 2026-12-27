import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6 shrink-0 fill-none stroke-current stroke-[1.75]"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const ChatIcon = () => (
  <Icon>
    <path d="M4 5h16v11H11l-5 4v-4H4z" />
  </Icon>
);

/** A bill with a torn lower edge, like the ones in the app. */
export const OrdersIcon = () => (
  <Icon>
    <path d="M6 3h12v18l-2-2-2 2-2-2-2 2-2-2-2 2zM9.5 8h5M9.5 12h5" />
  </Icon>
);

export const PastChatsIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
);

export const SettingsIcon = () => (
  <Icon>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="2.5" />
    <circle cx="8" cy="17" r="2.5" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const MicrophoneIcon = () => (
  <Icon>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Icon>
);

export const StopIcon = () => (
  <Icon>
    <rect x="7" y="7" width="10" height="10" rx="1.5" className="fill-current" />
  </Icon>
);

/** A banana leaf, which is also the app's favicon. */
export const LeafMark = () => (
  <svg aria-hidden="true" viewBox="0 0 32 32" className="size-7 shrink-0">
    <path d="M4 28C2 13 12 3 29 3c0 17-10 27-25 25Z" className="fill-leaf" />
    <path
      d="M4 28 22 10M11 21v-8M15.5 16.5V9M11 21h8M15.5 16.5H23"
      className="fill-none stroke-on-leaf stroke-[1.75]"
      strokeLinecap="round"
    />
  </svg>
);
