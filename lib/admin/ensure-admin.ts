import bcrypt from "bcryptjs";
import { AppUserRole, PrismaClient, type Prisma } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AdminCredentials = {
  email: string;
  password: string;
  name: string;
};

export type EnsureAdminResult = {
  created: boolean;
  updated: boolean;
  email: string;
  userId: string;
};

function isStrongAdminPassword(password: string): boolean {
  if (password.length < 10 || password.length > 200) return false;
  return /[A-Za-z]/.test(password) && /\d/.test(password);
}

/** Read admin login values from the environment. Never returns or logs a default password. */
export function readAdminCredentialsFromEnv(
  env: NodeJS.ProcessEnv = process.env
): AdminCredentials {
  const email = String(env.ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  const password = String(env.ADMIN_PASSWORD || "");
  const name = String(env.ADMIN_NAME || "Hassan's Parent").trim() || "Hassan's Parent";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("ADMIN_EMAIL must be set to a valid email address.");
  }
  if (!isStrongAdminPassword(password)) {
    throw new Error(
      "ADMIN_PASSWORD must be set to at least 10 characters and include a letter and a number."
    );
  }

  return { email, password, name };
}

async function syncAdminProfile(
  db: DbClient,
  appUserId: string,
  email: string,
  name: string,
  passwordHash: string
) {
  const linked = await db.adminUser.findUnique({ where: { appUserId } });
  const byEmail = await db.adminUser.findUnique({ where: { email } });

  if (linked) {
    if (byEmail && byEmail.id !== linked.id) {
      await db.adminUser.update({
        where: { id: byEmail.id },
        data: { appUserId: null },
      });
    }
    await db.adminUser.update({
      where: { id: linked.id },
      data: {
        email,
        name,
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      },
    });
    return;
  }

  if (byEmail) {
    await db.adminUser.update({
      where: { id: byEmail.id },
      data: {
        name,
        passwordHash,
        appUserId,
        failedLoginAttempts: 0,
        lockedUntil: null,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      },
    });
    return;
  }

  await db.adminUser.create({
    data: {
      email,
      name,
      passwordHash,
      role: "PARENT_ADMIN",
      appUserId,
    },
  });
}

/**
 * Create the admin account when none exists, or update the existing admin
 * email and password. Other site data is left unchanged.
 */
export async function ensureAdminAccount(
  db: PrismaClient,
  credentials: AdminCredentials = readAdminCredentialsFromEnv()
): Promise<EnsureAdminResult> {
  const passwordHash = await bcrypt.hash(credentials.password, 12);

  return db.$transaction(async (tx) => {
    const existingAdmin = await tx.appUser.findFirst({
      where: { role: AppUserRole.ADMIN },
      orderBy: { createdAt: "asc" },
    });
    const emailOwner = await tx.appUser.findUnique({
      where: { email: credentials.email },
    });

    if (emailOwner && existingAdmin && emailOwner.id !== existingAdmin.id) {
      throw new Error("ADMIN_EMAIL is already used by another account.");
    }

    if (existingAdmin) {
      const passwordChanged = existingAdmin.passwordHash
        ? !(await bcrypt.compare(credentials.password, existingAdmin.passwordHash))
        : true;
      const emailChanged = existingAdmin.email !== credentials.email;
      const updated = await tx.appUser.update({
        where: { id: existingAdmin.id },
        data: {
          email: credentials.email,
          passwordHash,
          displayName: credentials.name,
          role: AppUserRole.ADMIN,
          emailVerified: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
          ...(emailChanged || passwordChanged ? { sessionVersion: { increment: 1 } } : {}),
        },
      });
      await syncAdminProfile(tx, updated.id, credentials.email, credentials.name, passwordHash);
      return {
        created: false,
        updated: true,
        email: updated.email,
        userId: updated.id,
      };
    }

    if (emailOwner) {
      const promoted = await tx.appUser.update({
        where: { id: emailOwner.id },
        data: {
          passwordHash,
          displayName: credentials.name,
          role: AppUserRole.ADMIN,
          emailVerified: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
          sessionVersion: { increment: 1 },
        },
      });
      await syncAdminProfile(tx, promoted.id, credentials.email, credentials.name, passwordHash);
      return {
        created: false,
        updated: true,
        email: promoted.email,
        userId: promoted.id,
      };
    }

    const created = await tx.appUser.create({
      data: {
        email: credentials.email,
        passwordHash,
        displayName: credentials.name,
        role: AppUserRole.ADMIN,
        emailVerified: true,
      },
    });
    await syncAdminProfile(tx, created.id, credentials.email, credentials.name, passwordHash);
    return {
      created: true,
      updated: false,
      email: created.email,
      userId: created.id,
    };
  });
}
