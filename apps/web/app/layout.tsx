import type { Metadata, Viewport } from 'next';
import './globals.css';
import { TabBar } from '@/components/TabBar';
import { RegisterSW } from '@/components/RegisterSW';

export const metadata: Metadata = {
  title: 'Steady',
  description: 'Your training, with Coach in your pocket.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Steady', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#0E1013',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <TabBar />
        <RegisterSW />
      </body>
    </html>
  );
}
