-- CreateTable
CREATE TABLE "PersonalMcpToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "PersonalMcpToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "locationKey" TEXT,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sequence" SERIAL NOT NULL,
    "requestId" TEXT,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'complete',
    "activity" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PersonalMcpToken_digest_key" ON "PersonalMcpToken"("digest");

-- CreateIndex
CREATE INDEX "PersonalMcpToken_userId_createdAt_idx" ON "PersonalMcpToken"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_id_idx" ON "Conversation"("userId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ChatMessage_sequence_key" ON "ChatMessage"("sequence");

-- CreateIndex
CREATE INDEX "ChatMessage_conversationId_sequence_idx" ON "ChatMessage"("conversationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "ChatMessage_userId_requestId_key" ON "ChatMessage"("userId", "requestId");

-- AddForeignKey
ALTER TABLE "PersonalMcpToken" ADD CONSTRAINT "PersonalMcpToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Preserve existing transcripts without copying provider references or checkout artifacts.
INSERT INTO "Conversation" ("id", "userId", "title", "context", "updatedAt")
SELECT gen_random_uuid()::text, u."id",
       COALESCE(NULLIF(left(trim(regexp_replace(u."conversation"->'history'->0->>'text', '[[:space:]]+', ' ', 'g')), 62), ''), 'Earlier conversation'),
       jsonb_strip_nulls(jsonb_build_object('rules', u."conversation"->'rules', 'dish', u."conversation"->'dish',
           'unverifiedAllergy', u."conversation"->'unverifiedAllergy')), CURRENT_TIMESTAMP
FROM "User" u
WHERE CASE WHEN jsonb_typeof(u."conversation"->'history') = 'array'
    THEN jsonb_array_length(u."conversation"->'history') > 0 ELSE false END;

INSERT INTO "ChatMessage" ("id", "conversationId", "userId", "role", "text")
SELECT gen_random_uuid()::text, c."id", c."userId", m.value->>'role', m.value->>'text'
FROM "Conversation" c JOIN "User" u ON c."userId" = u."id"
CROSS JOIN LATERAL jsonb_array_elements(u."conversation"->'history') WITH ORDINALITY AS m(value, ordinal)
WHERE m.value->>'role' IN ('user', 'assistant') AND jsonb_typeof(m.value->'text') = 'string'
ORDER BY c."id", m.ordinal;
