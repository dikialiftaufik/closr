import type { Metadata } from "next";
import "@fontsource-variable/inter";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "Closr — Pencatatan Nota & Audit Kas",
  description:
    "AI agent yang mengubah foto nota dari chat menjadi data teraudit untuk tour operator dan pengelola vila.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        <TooltipProvider delayDuration={200}>
          {children}
          <Toaster position="top-right" closeButton />
        </TooltipProvider>
      </body>
    </html>
  );
}
