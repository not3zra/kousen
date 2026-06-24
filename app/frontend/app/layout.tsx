import type { Metadata } from "next";
import { Questrial } from "next/font/google";
import { Toaster } from "sonner";
import HeaderWrapper from "@/components/HeaderWrapper"; 
import "./globals.css";

const outfit = Questrial({
  subsets: ["latin"],
  weight: ['400'], 
  variable: '--font-outfit',
  display: 'swap',
});

export const metadata: Metadata = {
  title: "Kōsen - Stream At Light Speed",
  description: "Fast, secure multi-platform streaming application.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${outfit.variable} font-sans antialiased`}
      >
        <HeaderWrapper/>
        <Toaster position="bottom-right" />
        {children}
      </body>
    </html>
  );
}
