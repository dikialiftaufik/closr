import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "Closr — Pencatatan Nota & Audit Kas",
  description:
    "AI agent yang mengubah foto nota di WhatsApp menjadi data teraudit untuk tour operator dan pengelola vila.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
