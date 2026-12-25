import { PrismaClient } from "@prisma/client";
import { restoreDefaultWebsiteContent } from "../lib/admin/default-content";
import { ensureAdminAccount, readAdminCredentialsFromEnv } from "../lib/admin/ensure-admin";
import { loadLocalEnvFile } from "../lib/load-env";

const prisma = new PrismaClient();

async function main() {
  loadLocalEnvFile();
  const credentials = readAdminCredentialsFromEnv();
  const admin = await ensureAdminAccount(prisma, credentials);

  const currentSettings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
  if (currentSettings) {
    const oldAnnouncement = "Welcome to Hassan’s Young Creators Club — learn, build, and believe in yourself.";
    const oldFooter = "Designed with curiosity and built with confidence by Hassan.";
    const funLabAnnouncement = "Welcome to Hassaan FunLab — Play. Learn. Create. Explore.";
    const funLabFooter = "Hassaan FunLab. Play. Learn. Create. Explore.";
    if (
      currentSettings.homepageAnnouncement === oldAnnouncement ||
      currentSettings.homepageAnnouncement === funLabAnnouncement ||
      currentSettings.footerText === oldFooter ||
      currentSettings.footerText === funLabFooter
    ) {
      await prisma.siteSettings.update({
        where: { id: 1 },
        data: {
          homepageAnnouncement:
            currentSettings.homepageAnnouncement === oldAnnouncement ||
            currentSettings.homepageAnnouncement === funLabAnnouncement
              ? "Welcome to Hassaan’s website."
              : currentSettings.homepageAnnouncement,
          footerText:
            currentSettings.footerText === oldFooter || currentSettings.footerText === funLabFooter
              ? "Designed with curiosity and built with confidence by Hassaan."
              : currentSettings.footerText,
        },
      });
    }
  }

  await prisma.siteSettings.upsert({
    where: { id: 1 },
    update: {
      parentContactEmail: "",
    },
    create: {
      id: 1,
      parentContactEmail: "",
      privacyNotice:
        "This website belongs to a child. Contact is managed by a parent or guardian. We never ask children for home addresses, phone numbers, school names, or personal email addresses. Contact managed by Hassaan’s parent/guardian.",
      homepageAnnouncement: "Welcome to Hassaan’s website.",
      footerText: "Designed with curiosity and built with confidence by Hassaan.",
    },
  });

  const created = await restoreDefaultWebsiteContent(prisma);

  console.log("Seed complete.");
  console.log(`Admin AppUser UID: ${admin.userId}`);
  console.log(`Admin login email: ${admin.email}`);
  console.log("Admin password is read from ADMIN_PASSWORD and stored as a bcrypt hash.");
  console.log("Restored/verified default content groups:", created);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
