import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ukiyo-e Photo Converter",
  description:
    "Turn photos into ukiyo-e woodblock-print style images, entirely in your browser.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
