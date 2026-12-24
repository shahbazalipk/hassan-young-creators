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

function enabledOrDefault(value: boolean | null | undefined): boolean {
  return value !== false;
}

export async function getNikoSettings() {
  const settings = await prisma.nikoSetting.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
  });

  const patch: {
    nicoEnabled?: boolean;
    chatEnabled?: boolean;
    imageEnabled?: boolean;
    videoEnabled?: boolean;
  } = {};
  if (settings.nicoEnabled == null) patch.nicoEnabled = true;
  if (settings.chatEnabled == null) patch.chatEnabled = true;
  if (settings.imageEnabled == null) patch.imageEnabled = true;
  if (settings.videoEnabled == null) patch.videoEnabled = true;
  if (Object.keys(patch).length) {
    return prisma.nikoSetting.update({
      where: { id: settings.id },
      data: patch,
    });
  }

  return {
    ...settings,
    nicoEnabled: enabledOrDefault(settings.nicoEnabled),
    chatEnabled: enabledOrDefault(settings.chatEnabled),
    imageEnabled: enabledOrDefault(settings.imageEnabled),
    videoEnabled: enabledOrDefault(settings.videoEnabled),
  };
}

export async function isOwnerUnlimited(workspaceUserId?: string | null): Promise<boolean> {
  const settings = await getNikoSettings();
  if (!settings.unlimitedMode) return false;
  const admin = await requireAdmin();
  if (!admin) return false;
  if (workspaceUserId && workspaceUserId !== admin.appUser.id) return false;
  return true;
}
