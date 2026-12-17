import './global.css';
import { UiEffects } from './ui-effects';

export const metadata = {
  title: 'NexGen | Trika Technologies',
  description: 'Storefront rendered from the store configuration and published pages.',
};

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600;700&family=Manrope:wght@400;600;700&family=Merriweather:wght@400;700&family=Outfit:wght@400;600;700&family=Playfair+Display:wght@500;700&family=Plus+Jakarta+Sans:wght@400;600;700&family=Poppins:wght@400;500;600;700&family=Space+Grotesk:wght@400;600;700&display=swap';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
      <body suppressHydrationWarning>
        <UiEffects />
        {children}
      </body>
    </html>
  );
}
