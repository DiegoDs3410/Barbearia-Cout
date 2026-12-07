import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { BARBEARIA } from '@/lib/config';
import { nomeBarbeariaCache } from '@/services/marca';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export async function generateMetadata(): Promise<Metadata> {
  const nome = await nomeBarbeariaCache();
  return {
    title: `${nome} — ${BARBEARIA.slogan}`,
    description: `Agende seu horário e assine um plano mensal na ${nome}.`,
  };
}

export const viewport: Viewport = {
  themeColor: '#0A0A0A',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col overflow-x-hidden bg-cout-black text-neutral-100">
        {children}
      </body>
    </html>
  );
}
