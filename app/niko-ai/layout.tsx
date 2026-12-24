import type { Metadata } from "next";
import "./niko.css";

export const metadata: Metadata = {
  title: "Nico AI",
  description: "Chat, create images, edit videos, and bring your ideas to life.",
};

export default function NikoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
