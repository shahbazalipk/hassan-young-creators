-- Nico AI chat controls. Production also applies these via `prisma db push`.

ALTER TABLE "NikoWorkspace" ADD COLUMN "customInstructions" TEXT NOT NULL DEFAULT '';
ALTER TABLE "NikoWorkspace" ADD COLUMN "preferredModel" TEXT NOT NULL DEFAULT '';

ALTER TABLE "NikoChat" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "NikoChat" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "NikoSetting" ADD COLUMN "systemInstructions" TEXT NOT NULL DEFAULT '';
ALTER TABLE "NikoSetting" ADD COLUMN "voiceEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NikoSetting" ADD COLUMN "uploadsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NikoSetting" ADD COLUMN "ttsEnabled" BOOLEAN NOT NULL DEFAULT true;
