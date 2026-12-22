-- CreateTable
CREATE TABLE "SavedInvoice" (
    "userId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "changedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    "storedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "id"),
    CONSTRAINT "SavedInvoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SavedInvoice_userId_storedAt_id_idx" ON "SavedInvoice"("userId", "storedAt", "id");
