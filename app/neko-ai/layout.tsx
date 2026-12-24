import type { Metadata } from "next";
import "./neko.css";

export const metadata: Metadata = {
  title: "Neko AI",
  description: "What can I help with? Chat with Neko AI on Hassaan FunLab.",
};

export default function NekoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
