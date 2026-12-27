import type { ReactNode } from 'react';

interface PageProps {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}

/** A scrolling page inside the app frame. The chat has a layout of its own. */
export function Page({ title, intro, children }: PageProps) {
  return (
    // `relative` keeps visually hidden inputs inside this scrolling area, not below the whole app.
    <div className="relative h-full overflow-y-auto">
      <div className="max-w-3xl px-4 py-8 sm:px-6 lg:px-12 lg:py-12">
        <h1 className="heading text-3xl/tight sm:text-4xl/tight">{title}</h1>
        {intro && <p className="mt-2 max-w-prose text-ink-soft">{intro}</p>}
        {children}
      </div>
    </div>
  );
}
