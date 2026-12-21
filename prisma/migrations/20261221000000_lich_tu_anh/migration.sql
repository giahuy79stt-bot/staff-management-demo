-- CreateEnum
CREATE TYPE "ScheduleImportStatus" AS ENUM ('ANALYZING', 'FAILED', 'NEEDS_REVIEW', 'CONFIRMED', 'DISCARDED');

-- CreateTable
CREATE TABLE "ScheduleImport" (
    "id" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "status" "ScheduleImportStatus" NOT NULL,
    "model" TEXT NOT NULL,
    "analyzedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "aiResult" JSONB,
    "error" TEXT,
    "draft" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "confirmedBy" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "workShiftIds" TEXT[],
    "assignmentIds" TEXT[],
    "imagesExpireAt" TIMESTAMP(3) NOT NULL,
    "imagesPurgedAt" TIMESTAMP(3),

    CONSTRAINT "ScheduleImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleImportImage" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "data" BYTEA,
    "purgedAt" TIMESTAMP(3),

    CONSTRAINT "ScheduleImportImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduleImport_createdBy_createdAt_idx" ON "ScheduleImport"("createdBy", "createdAt");

-- CreateIndex
CREATE INDEX "ScheduleImport_status_idx" ON "ScheduleImport"("status");

-- CreateIndex
CREATE INDEX "ScheduleImport_imagesExpireAt_idx" ON "ScheduleImport"("imagesExpireAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleImportImage_importId_position_key" ON "ScheduleImportImage"("importId", "position");

-- AddForeignKey
ALTER TABLE "ScheduleImportImage" ADD CONSTRAINT "ScheduleImportImage_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ScheduleImport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

