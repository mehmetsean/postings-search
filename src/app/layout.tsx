import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "postings-search",
  description: "Search over synthetic job postings.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
