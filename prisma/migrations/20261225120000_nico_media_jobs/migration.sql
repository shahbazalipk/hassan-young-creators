-- Persist Nico AI media job IDs on chat messages so refresh can resume polling.
-- Production also applies this via `prisma db push`.

ALTER TABLE "NikoMessage" ADD COLUMN "jobId" TEXT NOT NULL DEFAULT '';
CREATE INDEX "NikoMessage_jobId_idx" ON "NikoMessage"("jobId");
