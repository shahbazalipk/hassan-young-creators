/**
 * Create or update the admin account from ADMIN_EMAIL / ADMIN_PASSWORD.
 * Does not restore website content or change other database records.
 * Never prints the password.
 */
import { PrismaClient } from "@prisma/client";
import { ensureAdminAccount, readAdminCredentialsFromEnv } from "../lib/admin/ensure-admin";
import { loadLocalEnvFile } from "../lib/load-env";

async function main() {
  loadLocalEnvFile();
  const credentials = readAdminCredentialsFromEnv();
  const prisma = new PrismaClient();

  try {
    const result = await ensureAdminAccount(prisma, credentials);
    console.log(result.created ? "Admin account created." : "Admin account updated.");
    console.log(`Admin login email: ${result.email}`);
    console.log("Password stored as a bcrypt hash. It is not printed.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Admin setup failed.");
  process.exit(1);
});
