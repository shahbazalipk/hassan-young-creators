import type { Metadata } from "next";
import "./nico.css";

export const metadata: Metadata = {
  title: "Nico AI",
  description: "Nico AI is a helpful, friendly and honest AI assistant on Hassaan FunLab.",
  alternates: {
    canonical: "/nico-ai",
  },
  openGraph: {
    url: "/nico-ai",
  },
};

export default function NicoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
