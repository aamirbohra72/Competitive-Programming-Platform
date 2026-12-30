-- CreateTable
CREATE TABLE "CompanionSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanionSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "inContext" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanionMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionChunk" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "embedding" vector(384) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanionChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanionSession_userId_updatedAt_idx" ON "CompanionSession"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "CompanionMessage_sessionId_createdAt_idx" ON "CompanionMessage"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "CompanionMessage_createdAt_idx" ON "CompanionMessage"("createdAt");

-- AddForeignKey
ALTER TABLE "CompanionSession" ADD CONSTRAINT "CompanionSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionMessage" ADD CONSTRAINT "CompanionMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CompanionSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
