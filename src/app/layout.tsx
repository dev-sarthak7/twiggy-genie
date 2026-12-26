import type { Metadata } from 'next';
import { Anek_Devanagari, Anek_Latin } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// One family in both scripts, because people order in English, Hindi and a mix of the two.
const latin = Anek_Latin({ subsets: ['latin'], variable: '--font-anek-latin' });
const devanagari = Anek_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-anek-devanagari',
});

export const metadata: Metadata = {
  title: 'Twiggy Genie',
  description: 'Order food by saying what you feel like eating.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${latin.variable} ${devanagari.variable}`}>
      <body>{children}</body>
    </html>
  );
}
