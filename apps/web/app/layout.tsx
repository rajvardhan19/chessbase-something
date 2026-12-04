import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Knightspace · Opening Universe",
  description: "Explore exact chess positions, transpositions and historic games in a spatial opening universe.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
