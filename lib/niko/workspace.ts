import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { randomToken } from "@/lib/security";

export const NIKO_WORKSPACE_COOKIE = "niko_workspace";

export async function getOrCreateWorkspace() {
  const jar = await cookies();
  const existing = jar.get(NIKO_WORKSPACE_COOKIE)?.value || "";
  const user = await requireUser();

  if (existing) {
    const found = await prisma.nikoWorkspace.findUnique({ where: { id: existing } });
    if (found) {
      if (user && found.userId !== user.user.id) {
        await prisma.nikoWorkspace.update({
          where: { id: found.id },
          data: { userId: user.user.id },
        });
      }
      return found;
    }
  }

  const id = `nw_${randomToken(18)}`;
  const created = await prisma.nikoWorkspace.create({
    data: { id, userId: user?.user.id || null },
  });
  jar.set(NIKO_WORKSPACE_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return created;
}

export async function getNikoSettings() {
  return prisma.nikoSetting.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
  });
}

export async function isOwnerUnlimited(workspaceUserId?: string | null): Promise<boolean> {
  const settings = await getNikoSettings();
  if (!settings.unlimitedMode) return false;
  const admin = await requireAdmin();
  if (!admin) return false;
  if (workspaceUserId && workspaceUserId !== admin.appUser.id) return false;
  return true;
}
