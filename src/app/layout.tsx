import type { Metadata } from "next";
import { AccountBar } from "@/components/AccountBar";
import { AccountProvider } from "@/components/AccountProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "postings-search",
  description: "Search over synthetic job postings.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to main content
        </a>
        <AccountProvider>
          <AccountBar />
          {children}
        </AccountProvider>
      </body>
    </html>
  );
}
