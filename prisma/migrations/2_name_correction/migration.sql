-- CreateEnum
CREATE TYPE "NameCorrectionRisk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "NameCorrectionStatus" AS ENUM ('PENDING', 'NEEDS_INFORMATION', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "correctionRecoveryAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CorrectionDevice" (
    "userId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionDevice_pkey" PRIMARY KEY ("userId","digest")
);

-- CreateTable
CREATE TABLE "CorrectionSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "authenticatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "deviceDigest" TEXT NOT NULL,
    "recognizedDevice" BOOLEAN NOT NULL,
    "networkDigest" TEXT,

    CONSTRAINT "CorrectionSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionLoginFailure" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionLoginFailure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionPasskey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL,
    "transports" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionPasskey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionPasskeyEnrollment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorrectionPasskeyEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NameCorrectionAttempt" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "risk" "NameCorrectionRisk" NOT NULL,
    "riskReasons" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "passwordAt" TIMESTAMP(3),
    "deviceVerifiedAt" TIMESTAMP(3),
    "permissionUntil" TIMESTAMP(3),
    "challenge" TEXT,
    "challengeUntil" TIMESTAMP(3),

    CONSTRAINT "NameCorrectionAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NameCorrectionFlag" (
    "attemptId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NameCorrectionFlag_pkey" PRIMARY KEY ("attemptId")
);

-- CreateTable
CREATE TABLE "NameCorrectionRequest" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "currentName" TEXT NOT NULL,
    "proposedName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "NameCorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "NameCorrectionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NameCorrectionEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NameCorrectionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NameCorrectionReviewerScope" (
    "reviewerId" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,

    CONSTRAINT "NameCorrectionReviewerScope_pkey" PRIMARY KEY ("reviewerId","citizenId")
);

-- CreateIndex
CREATE INDEX "CorrectionSession_userId_expiresAt_idx" ON "CorrectionSession"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "CorrectionLoginFailure_userId_createdAt_idx" ON "CorrectionLoginFailure"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionPasskey_userId_createdAt_idx" ON "CorrectionPasskey"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "NameCorrectionAttempt_citizenId_sessionId_expiresAt_idx" ON "NameCorrectionAttempt"("citizenId", "sessionId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "NameCorrectionRequest_attemptId_key" ON "NameCorrectionRequest"("attemptId");

-- CreateIndex
CREATE INDEX "NameCorrectionRequest_status_submittedAt_idx" ON "NameCorrectionRequest"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "NameCorrectionEvent_requestId_createdAt_idx" ON "NameCorrectionEvent"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "NameCorrectionReviewerScope_citizenId_idx" ON "NameCorrectionReviewerScope"("citizenId");

-- AddForeignKey
ALTER TABLE "CorrectionDevice" ADD CONSTRAINT "CorrectionDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionSession" ADD CONSTRAINT "CorrectionSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionLoginFailure" ADD CONSTRAINT "CorrectionLoginFailure_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionPasskey" ADD CONSTRAINT "CorrectionPasskey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionPasskeyEnrollment" ADD CONSTRAINT "CorrectionPasskeyEnrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionAttempt" ADD CONSTRAINT "NameCorrectionAttempt_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionFlag" ADD CONSTRAINT "NameCorrectionFlag_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "NameCorrectionAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionRequest" ADD CONSTRAINT "NameCorrectionRequest_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "NameCorrectionAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionEvent" ADD CONSTRAINT "NameCorrectionEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "NameCorrectionRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionEvent" ADD CONSTRAINT "NameCorrectionEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionReviewerScope" ADD CONSTRAINT "NameCorrectionReviewerScope_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameCorrectionReviewerScope" ADD CONSTRAINT "NameCorrectionReviewerScope_citizenId_fkey" FOREIGN KEY ("citizenId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

