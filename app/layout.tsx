import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://conscious-log-saas.dkhorram.chatgpt.site"),
  title: "Conscious Log",
  description:
    "A private, mindful capture workspace with tenant-scoped collaboration and governed LifeTilo routing.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title: "Conscious Log",
    description: "Capture clearly. Reflect privately.",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Conscious Log private capture workspace" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Conscious Log",
    description: "Capture clearly. Reflect privately.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
