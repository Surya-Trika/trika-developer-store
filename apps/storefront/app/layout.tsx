import './global.css';
import { UiEffects } from './ui-effects';

export const metadata = {
  title: 'Trika Developer Store',
  description: 'Storefront rendered from the store configuration and published pages.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <UiEffects />
        {children}
      </body>
    </html>
  );
}
