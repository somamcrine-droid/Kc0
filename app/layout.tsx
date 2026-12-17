import { Analytics } from '@vercel/analytics/next'
import { CapacitorAppBootstrap } from '@/components/kc0/capacitor-app-bootstrap'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: 'KC0 | Chess Engine Lab',
  applicationName: 'KC0',
  metadataBase: new URL('https://tonkao.xyz'),
  appleWebApp: {
    capable: true,
    title: 'Kao AI',
    statusBarStyle: 'black-translucent',
  },
  description: 'KC0 is a browser-based chess engine lab for playing, analysis, and game review. Read support information and the privacy policy.',
  keywords: ['KC0 chess engine', 'browser chess analysis', 'chess engine support', 'KC0 privacy policy'],
  alternates: {
    canonical: 'https://tonkao.xyz',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'KC0 V6.1 | Positional Chess Engine Lab',
    description: 'Explore KC0, a browser-based chess engine developed by Tonkao. Play, analyze positions, review games, and experiment with chess engine evaluation.',
    siteName: 'Tonkao.xyz',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'KC0 V6.1 | Positional Chess Engine Lab',
    description: 'A browser-based chess engine developed by Tonkao. Play, analyze, and explore KC0 at Tonkao.xyz.',
  },
  generator: 'v0.app',
  icons: {
    icon: '/kc0-logo.jpg',
    apple: '/kc0-logo.jpg',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark light',
  themeColor: '#111615',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <CapacitorAppBootstrap />
        {children}
        {process.env.NODE_ENV === 'production' && process.env.CAPACITOR_BUILD !== 'true' && <Analytics />}
      </body>
    </html>
  )
}
