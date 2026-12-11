import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Peerdrive — Text-to-Drive Fleet Console", template: "%s · Peerdrive" },
  description: "Manage San Francisco car rentals by SMS and monitor fleet availability and booking activity live.",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
