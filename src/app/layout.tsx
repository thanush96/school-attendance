import type { Metadata, Viewport } from "next";
import { TeacherThemeProvider } from "@/components/TeacherThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "BT/Palchenai TMV - Teacher Attendance",
  description: "Teacher attendance tracking for BT/KK/Palchenai Tamil Maha Vidyalayam",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Palchenai TMV",
    startupImage: [
      {
        url: "/icons/apple-startup-390x844.png",
        media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
    ],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#090d16" },
    { media: "(prefers-color-scheme: dark)", color: "#090d16" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </head>
      <body className="bg-[var(--app-bg)] text-[var(--app-fg)] antialiased">
        <div className="app-shell bg-[var(--app-bg)] text-[var(--app-fg)]">
          <TeacherThemeProvider>
            {children}
          </TeacherThemeProvider>
          <script
            dangerouslySetInnerHTML={{
              __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('/sw.js').catch(() => {});
                });
              }
            `,
            }}
          />
        </div>
      </body>
    </html>
  );
}
