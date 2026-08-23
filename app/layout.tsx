import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AKU Programme Review System",
  description: "Academic Quality Framework — programme review workflow management",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-paper text-ink">{children}</body>
    </html>
  );
}
