import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Illusion — Painel Staff",
  description: "Painel de controle da Illusion Community",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
