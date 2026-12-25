// app/layout.tsx
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Geist, Geist_Mono } from "next/font/google";
import { cn } from "@/lib/utils";
import PageTransition from "@/components/PageTransition";
import AppFooter from "@/components/sections/AppFooter";

// One clean grotesk for text and display (--font-display points at it in
// globals.css; display sizes just track tighter), and its mono sibling for
// labels and figures. Both are variable fonts.
const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' });

// viewport-fit=cover paints under the notch / home indicator (fixed UI pads
// itself back out with env(safe-area-inset-*)); resizes-content lets the
// Android keyboard shrink the layout viewport. The site is dark regardless of
// OS setting, so one dark theme colour is correct for both schemes.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#000000',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  title: "Launch Window",
  description: "Track upcoming space launches",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={cn(
        "font-sans",
        geist.variable,
        geistMono.variable
      )}
    >
      <body>
        {/* `page-frame` is a stable wrapper that PageTransition animates
            during route changes. AppFooter sits inside it so the footer
            participates in the same transform as the rest of the page. */}
        <div id="page-frame" className="relative">
          {children}
          <AppFooter />
        </div>
        <PageTransition />
      </body>
    </html>
  );
}
