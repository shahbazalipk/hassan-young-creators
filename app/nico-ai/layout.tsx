import type { Metadata } from "next";
import "./nico.css";

export const metadata: Metadata = {
  title: "Nico AI",
  description: "Hi, I’m Nico AI on Hassaan FunLab. How can I help you today?",
};

export default function NicoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
