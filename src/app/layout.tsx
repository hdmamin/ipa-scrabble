import type { Metadata } from "next";
import { Caveat, Patrick_Hand, Andika, Geist_Mono } from "next/font/google";
import "./globals.css";

// Field-notes type system:
//  - Caveat:       big handwritten display type (the title, headings)
//  - Patrick Hand: neat handwriting for UI labels, buttons, annotations
//  - Andika:       SIL literacy font — full IPA coverage + legible body text
//  - Geist Mono:   kept for the technical connection diagnostics
const caveat = Caveat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-caveat",
});

const patrickHand = Patrick_Hand({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-patrick",
});

const andika = Andika({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-andika",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "IPA Scrabble",
  description:
    "Multiplayer Scrabble with the International Phonetic Alphabet — play with a friend from anywhere, no accounts.",
  keywords: ["IPA", "Scrabble", "phonetics", "linguistics", "multiplayer game"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${caveat.variable} ${patrickHand.variable} ${andika.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
      </body>
    </html>
  );
}
