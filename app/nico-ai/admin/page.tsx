import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { NikoAdmin } from "@/components/niko/NikoAdmin";
import "../nico.css";

export const dynamic = "force-dynamic";

export default async function NicoAdminPage() {
  const auth = await requireAdmin();
  if (!auth) {
    redirect("/nico-ai");
  }
  return <NikoAdmin />;
}
