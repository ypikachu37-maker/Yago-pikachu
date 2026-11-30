import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YP Barber | Mais que corte, estilo de vida",
  description: "Agende seu horário e acompanhe sua experiência na YP Barber, North Shopping Jóquei.",
  applicationName: "YP Barber",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}