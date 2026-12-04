import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TWENDE GREEN | Intelligent Plastic Waste & Recycling Platform",
  description:
    "Real-time waste collection, plastic inventory, press-moulding recycling, eco-furniture manufacturing, and carbon impact platform for Kenya.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-gray-900 antialiased">
        {children}
      </body>
    </html>
  );
}
