import type { Metadata, Viewport } from 'next';
import { APP_NAME } from '@xatu/config/brand';
import '@fontsource-variable/figtree';
import '@fontsource-variable/noto-sans-tamil';
import { THEME_SCRIPT } from '@/components/shell/theme-script';
import './globals.css';

export const metadata: Metadata = {
  title: `${APP_NAME} staff console`,
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  themeColor: '#0a3323',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme is set on <html> before React starts, so its attribute may differ here.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
