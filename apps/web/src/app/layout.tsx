import type { Metadata, Viewport } from 'next';
import { Archivo, Public_Sans } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { AppShell } from '@/components/layout/app-shell';
import { AuthProvider } from '@/features/auth/auth-provider';
import { RouteGuard } from '@/features/auth/route-guard';
import { SITE_URL } from '@/features/landing/seo';
import { SerwistProvider } from './serwist-provider';
import './globals.css';

const publicSans = Public_Sans({ variable: '--font-public-sans', subsets: ['latin'] });
const archivo = Archivo({ variable: '--font-archivo', subsets: ['latin'], weight: ['700', '800'] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Tranquera',
  title: { default: 'Tranquera', template: '%s · Tranquera' },
  description: 'Datos de campos compartidos entre responsables y profesionales.',
  openGraph: { type: 'website', locale: 'es_AR', siteName: 'Tranquera' },
  twitter: { card: 'summary_large_image' },
  appleWebApp: { capable: true, title: 'Tranquera', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#1a2b1e',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <html lang="es-AR" className={`${publicSans.variable} ${archivo.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js">
          <NextIntlClientProvider locale="es-AR" messages={messages}>
            <AuthProvider>
              <AppShell>
                <RouteGuard>{children}</RouteGuard>
              </AppShell>
            </AuthProvider>
          </NextIntlClientProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
