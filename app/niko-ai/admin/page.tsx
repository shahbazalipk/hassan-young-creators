import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { NikoAdmin } from "@/components/niko/NikoAdmin";

export const dynamic = "force-dynamic";

export default async function NikoAdminPage() {
  const auth = await requireAdmin();
  if (!auth) {
    redirect("/admin/login?next=/niko-ai/admin");
  }
  return <NikoAdmin />;
}
