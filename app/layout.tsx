import './globals.css';
import type { Metadata, Viewport } from 'next';
import { SATOSHI_STYLESHEET } from '@/lib/fonts';
import { ConvexClientProvider } from '@/lib/providers/convex-provider';
import { ToastProvider } from '@/components/toast-provider';
import { IntlProvider } from '@/lib/providers/intl-provider';
import { ClerkProviderWrapper } from '@/lib/providers/clerk-provider-wrapper';
import { ClerkLocalizationProvider } from '@/lib/context/clerk-localization-context';

export const metadata: Metadata = {
  title: 'Tasteo - Menús Digitales',
  description: 'Convierte tu menú en una experiencia inolvidable con Tasteo.',
};

export const viewport: Viewport = {
  maximumScale: 1
};


export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" data-scroll-behavior="smooth">
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={SATOSHI_STYLESHEET} />
      </head>
      <body className="min-h-[100dvh]">
        <IntlProvider>
          <ClerkLocalizationProvider>
            <ClerkProviderWrapper>
              <ConvexClientProvider>
                {children}
                <ToastProvider />
              </ConvexClientProvider>
            </ClerkProviderWrapper>
          </ClerkLocalizationProvider>
        </IntlProvider>
      </body>
    </html>
  );
}
