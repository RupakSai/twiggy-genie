import type { Metadata } from 'next';
import './globals.css';

const origin = URL.parse(process.env.APP_ORIGIN ?? '');
export const metadata: Metadata = {
  ...(origin?.protocol === 'https:' && { metadataBase: origin, alternates: { canonical: '/' } }),
  title: 'Twiggy Genie · Order with a conversation',
  description: 'Find a meal that fits your tastes, preferences and budget.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* Browser extensions such as ColorZilla can add body attributes before hydration. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
