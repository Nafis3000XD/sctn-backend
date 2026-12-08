ALTER TABLE "User" ADD COLUMN "isDemoAccount" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "loginIp" TEXT,
    "demoVerifiedUntil" DATETIME,
    CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CorrectionRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "citizenProfileId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "originalValue" TEXT,
    "proposedValue" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK ("status" IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),
    "pendingKey" TEXT,
    "verification" TEXT NOT NULL CHECK ("verification" IN ('AUTHENTICATED_SESSION', 'SIMULATED_DEMO')),
    "requestIp" TEXT,
    "ipChanged" BOOLEAN,
    "reviewedBy" TEXT,
    "reviewNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "reviewedAt" DATETIME,
    CHECK (("status" = 'PENDING_REVIEW' AND "pendingKey" IS NOT NULL AND "reviewedAt" IS NULL) OR ("status" <> 'PENDING_REVIEW' AND "pendingKey" IS NULL AND "reviewedAt" IS NOT NULL)),
    CONSTRAINT "CorrectionRequest_citizenProfileId_fkey" FOREIGN KEY ("citizenProfileId") REFERENCES "CitizenProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CorrectionRequest_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CorrectionEvidence" (
    "requestId" TEXT NOT NULL PRIMARY KEY,
    "mimeType" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    CONSTRAINT "CorrectionEvidence_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "CorrectionRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AuthSession_userId_idx" ON "AuthSession"("userId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CorrectionRequest_pendingKey_key" ON "CorrectionRequest"("pendingKey");

-- CreateIndex
CREATE INDEX "CorrectionRequest_citizenProfileId_createdAt_idx" ON "CorrectionRequest"("citizenProfileId", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionRequest_citizenProfileId_field_createdAt_idx" ON "CorrectionRequest"("citizenProfileId", "field", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionRequest_status_createdAt_idx" ON "CorrectionRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionRequest_createdAt_idx" ON "CorrectionRequest"("createdAt");
