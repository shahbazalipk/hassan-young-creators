import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminLoginLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireAdmin();
  if (auth) {
    redirect("/admin");
  }
  return children;
}
