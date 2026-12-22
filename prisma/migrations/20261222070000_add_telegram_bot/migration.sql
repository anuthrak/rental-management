-- AlterTable
ALTER TABLE "SavedInvoice" ADD COLUMN "paidAt" DATETIME;

-- CreateTable
CREATE TABLE "TelegramLink" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "chatId" TEXT,
    "linkCodeHash" TEXT,
    "linkCodeExpiresAt" DATETIME,
    "language" TEXT NOT NULL,
    "reminderDay" INTEGER NOT NULL DEFAULT 1,
    "remindedMonth" TEXT,
    CONSTRAINT "TelegramLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "TelegramLink_chatId_key" ON "TelegramLink"("chatId");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramLink_linkCodeHash_key" ON "TelegramLink"("linkCodeHash");
