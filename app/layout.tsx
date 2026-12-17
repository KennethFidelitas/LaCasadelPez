import type { Metadata, Viewport } from 'next'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Acuario La Casa del Pez | Peces Tropicales y Acuarios',
  description: 'Tu tienda de confianza para peces tropicales, acuarios personalizados, accesorios y todo lo que necesitas para tu acuario. Expertos en acuarismo desde hace más de 10 años.',
  keywords: ['acuario', 'peces tropicales', 'acuarios personalizados', 'tienda de peces', 'acuarismo', 'peceras'],
  generator: 'v0.app',
  icons: {
    icon: { url: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
    apple: { url: '/icon-la-casa-del-pez-180.png', sizes: '180x180', type: 'image/png' },
  },
}

export const viewport: Viewport = {
  themeColor: '#1a5f7a',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es">
      <body className="font-sans antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  )
}
