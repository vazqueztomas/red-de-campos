import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { AppShell } from '@/components/layout/app-shell';
import { AuthProvider } from '@/features/auth/auth-provider';
import { RouteGuard } from '@/features/auth/route-guard';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  applicationName: 'Red de Campos',
  title: { default: 'Red de Campos', template: '%s · Red de Campos' },
  description: 'Datos de campos compartidos entre responsables y profesionales.',
  appleWebApp: { capable: true, title: 'Red de Campos', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#15803d',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const messages = await getMessages();
  return (
    <html lang="es-AR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider locale="es-AR" messages={messages}>
          <AuthProvider>
            <AppShell>
              <RouteGuard>{children}</RouteGuard>
            </AppShell>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
