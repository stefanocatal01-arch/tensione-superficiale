import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tensione superficiale — Tappeto elastico",
  description:
    "Simulatore interattivo: un peso deforma un tappeto elastico. Esplora la relazione tra forza peso, gravità, tensione superficiale e deformazione.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
