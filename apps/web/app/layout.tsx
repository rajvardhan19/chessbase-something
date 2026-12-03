import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Continuum · Opening Universe",
  description: "Explore a 3D map of chess openings, discover historic positions, and play your own continuations.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
