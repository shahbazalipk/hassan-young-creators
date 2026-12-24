import type { Metadata } from "next";
import "./niko.css";

export const metadata: Metadata = {
  title: "Neko AI",
  description: "Chat, create images, edit videos, and bring your ideas to life.",
};

export default function NikoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
