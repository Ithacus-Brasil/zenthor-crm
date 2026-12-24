import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

export const metadata: Metadata = {
  title: 'Zenthor CRM',
  description: 'CRM da Zenthor EV',
  // The tab and home-screen icons come from app/favicon.ico, app/icon.svg
  // and app/apple-icon.png. These lines name the iPhone shortcut and let it
  // open full screen, like an installed app.
  appleWebApp: {
    capable: true,
    title: 'Zenthor CRM',
    statusBarStyle: 'default',
  },
};

// resizes-content: on Android Chrome the keyboard shrinks the page, so the
// message box and other bottom controls stay visible above it.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-content',
  // Lets the phone tab bar pad itself above the iPhone home indicator.
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={archivo.variable}>
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
