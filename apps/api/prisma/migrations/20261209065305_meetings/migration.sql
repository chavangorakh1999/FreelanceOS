-- CreateEnum
CREATE TYPE "MeetingSource" AS ENUM ('RECORDED', 'UPLOADED', 'PASTED');

-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('TRANSCRIBING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "MeetingNoteKind" AS ENUM ('REQUIREMENTS', 'PROPOSAL_BREAKDOWN');

-- CreateEnum
CREATE TYPE "MeetingNoteStatus" AS ENUM ('GENERATING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "meetings" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "clientId" UUID,
    "projectId" UUID,
    "engagementId" UUID,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL,
    "source" "MeetingSource" NOT NULL,
    "status" "MeetingStatus" NOT NULL,
    "durationSec" INTEGER,
    "language" TEXT,
    "audioKey" TEXT,
    "audioMime" TEXT,
    "audioBytes" INTEGER,
    "transcript" TEXT,
    "segments" JSONB,
    "speakerNames" JSONB NOT NULL DEFAULT '{}',
    "error" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_notes" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "meetingId" UUID NOT NULL,
    "kind" "MeetingNoteKind" NOT NULL,
    "status" "MeetingNoteStatus" NOT NULL,
    "content" JSONB,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "meeting_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meetings_audioKey_key" ON "meetings"("audioKey");

-- CreateIndex
CREATE INDEX "meetings_workspaceId_occurredAt_idx" ON "meetings"("workspaceId", "occurredAt");

-- CreateIndex
CREATE INDEX "meetings_workspaceId_clientId_idx" ON "meetings"("workspaceId", "clientId");

-- CreateIndex
CREATE INDEX "meetings_workspaceId_projectId_idx" ON "meetings"("workspaceId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "meeting_notes_meetingId_kind_key" ON "meeting_notes"("meetingId", "kind");

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "engagements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_notes" ADD CONSTRAINT "meeting_notes_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
