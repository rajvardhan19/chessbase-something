import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Continuum · Chess in context",
  description: "Explore the games, choices, and connections behind every position. Local synthetic replay demonstration.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
