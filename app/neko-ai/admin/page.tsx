import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { NikoAdmin } from "@/components/niko/NikoAdmin";
import "../neko.css";

export const dynamic = "force-dynamic";

export default async function NekoAdminPage() {
  const auth = await requireAdmin();
  if (!auth) {
    redirect("/neko-ai");
  }
  return <NikoAdmin />;
}
