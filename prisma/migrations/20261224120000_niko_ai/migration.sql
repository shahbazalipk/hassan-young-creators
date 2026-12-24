-- Niko AI workspace tables. Production also applies these via `prisma db push`.

CREATE TABLE "NikoWorkspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "NikoProject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NikoProject_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "NikoWorkspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "NikoChat" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "title" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NikoChat_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "NikoWorkspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NikoChat_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "NikoProject" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "NikoMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "chatId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "attachments" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NikoMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "NikoChat" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "NikoAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "chatId" TEXT,
    "projectId" TEXT,
    "kind" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "shareToken" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NikoAsset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "NikoWorkspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NikoAsset_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "NikoProject" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "NikoJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "inputJson" TEXT NOT NULL,
    "outputJson" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NikoJob_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "NikoWorkspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "NikoSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "unlimitedMode" BOOLEAN NOT NULL DEFAULT false,
    "chatProvider" TEXT NOT NULL DEFAULT 'openai-compatible',
    "imageProvider" TEXT NOT NULL DEFAULT 'openai-compatible',
    "videoProvider" TEXT NOT NULL DEFAULT 'generic-http',
    "chatModel" TEXT NOT NULL DEFAULT '',
    "imageModel" TEXT NOT NULL DEFAULT '',
    "videoModel" TEXT NOT NULL DEFAULT '',
    "guestDailyChatLimit" INTEGER NOT NULL DEFAULT 40,
    "guestDailyImageLimit" INTEGER NOT NULL DEFAULT 8,
    "guestDailyVideoLimit" INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE "NikoUsage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "NikoUsage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "NikoWorkspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "NikoWorkspace_userId_idx" ON "NikoWorkspace"("userId");
CREATE INDEX "NikoProject_workspaceId_idx" ON "NikoProject"("workspaceId");
CREATE INDEX "NikoChat_workspaceId_updatedAt_idx" ON "NikoChat"("workspaceId", "updatedAt");
CREATE INDEX "NikoMessage_chatId_createdAt_idx" ON "NikoMessage"("chatId", "createdAt");
CREATE UNIQUE INDEX "NikoAsset_shareToken_key" ON "NikoAsset"("shareToken");
CREATE INDEX "NikoAsset_workspaceId_kind_createdAt_idx" ON "NikoAsset"("workspaceId", "kind", "createdAt");
CREATE INDEX "NikoJob_workspaceId_createdAt_idx" ON "NikoJob"("workspaceId", "createdAt");
CREATE UNIQUE INDEX "NikoUsage_workspaceId_day_kind_key" ON "NikoUsage"("workspaceId", "day", "kind");
