import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false, // rarely used: do not download it on every first paint
});

export const metadata: Metadata = {
  title: { default: "NAFA CRM", template: "%s · NAFA CRM" },
  description: "Private internal CRM for NAFA Events & Activations.",
  robots: { index: false, follow: false },
  applicationName: "NAFA CRM",
  appleWebApp: { capable: true, title: "NAFA CRM", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#090909" },
    { media: "(prefers-color-scheme: dark)", color: "#090909" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} font-sans h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans antialiased text-foreground bg-background">
        {children}
        <Toaster
          position="top-right"
          style={
            {
              "--normal-bg": "var(--surface)",
              "--normal-text": "var(--foreground)",
              "--normal-border": "var(--border)",
            } as React.CSSProperties
          }
          toastOptions={{
            classNames: { toast: "!rounded-md !border !border-border" },
          }}
        />
      </body>
    </html>
  );
}
