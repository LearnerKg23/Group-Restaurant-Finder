import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Group Restaurant Finder | Fair Meeting Point & Live Voting',
  description:
    'Find the fairest restaurant for your group using Welzl Minimum Enclosing Circle and real-time travel times.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta name="color-scheme" content="dark" />
      </head>
      <body className="min-h-screen bg-[#0f0f11] text-zinc-100 antialiased selection:bg-emerald-400/20 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
