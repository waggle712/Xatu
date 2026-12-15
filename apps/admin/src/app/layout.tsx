import type { Metadata } from 'next';
import { APP_NAME } from '@xatu/config/brand';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_NAME} staff console`,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
