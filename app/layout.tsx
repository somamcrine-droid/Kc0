import { Analytics } from '@vercel/analytics/next'
import { CapacitorAppBootstrap } from '@/components/kc0/capacitor-app-bootstrap'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'

const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: 'Kao AI | KC0 Chess Engine Lab',
  applicationName: 'Kao AI',
  appleWebApp: {
    capable: true,
    title: 'Kao AI',
    statusBarStyle: 'black-translucent',
  },
  description: 'KC0 V6.1 explores dynamic piece activity, pawn structure, outposts, king safety, coordination, positional evaluation, and searched candidate chess lines in the browser.',
  keywords: ['KC0 V6.1', 'KC0 chess engine', 'positional chess evaluation', 'browser chess analysis', 'chess engine candidate lines'],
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
