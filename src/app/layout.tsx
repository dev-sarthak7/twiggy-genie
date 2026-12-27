import type { Metadata, Viewport } from 'next';
import { Anek_Devanagari, Anek_Latin } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// One family in both scripts, because people order in English, Hindi and a mix of the two.
const latin = Anek_Latin({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-anek-latin',
});
const devanagari = Anek_Devanagari({
  subsets: ['devanagari'],
  axes: ['wdth'],
  variable: '--font-anek-devanagari',
});

export const metadata: Metadata = {
  title: { default: 'Twiggy Genie', template: '%s | Twiggy Genie' },
  description: 'Order food by saying what you feel like eating.',
};

export const viewport: Viewport = {
  themeColor: '#eef2f0',
  // The page shrinks when a phone's keyboard opens, so the message box stays in view.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions add attributes to <html> before React loads, which React would report as a
    // mismatch. This silences that for this one element only, not for anything inside it.
    <html
      lang="en-IN"
      className={`${latin.variable} ${devanagari.variable}`}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
