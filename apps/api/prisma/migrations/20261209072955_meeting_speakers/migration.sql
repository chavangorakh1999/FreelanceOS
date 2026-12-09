-- AlterTable
ALTER TABLE "meetings" ADD COLUMN     "speakerCount" INTEGER,
ADD COLUMN     "splitChannels" BOOLEAN NOT NULL DEFAULT false;
