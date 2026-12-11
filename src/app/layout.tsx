import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Peerdrive — Good cars. Good to go.", template: "%s · Peerdrive" },
  description: "Find and hold a neighbor's car in San Francisco. Good cars, close by, just a text away.",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
