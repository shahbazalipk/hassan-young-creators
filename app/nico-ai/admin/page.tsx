import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { NikoAdmin } from "@/components/niko/NikoAdmin";

export const dynamic = "force-dynamic";

export default async function NicoAdminPage() {
  const auth = await requireAdmin();
  if (!auth) {
    redirect("/admin/login?next=/nico-ai/admin");
  }
  return <NikoAdmin />;
}
