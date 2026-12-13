import type { Metadata } from 'next';
import { Urbanist } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// The app's one font: a geometric sans, used at regular weight (Place card prototype, variant D).
const urbanist = Urbanist({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'Helsinki Urban Sketchers — Places',
  description: 'Places where the Helsinki Urban Sketchers club sketches.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={urbanist.variable}>
      <body>{children}</body>
    </html>
  );
}
