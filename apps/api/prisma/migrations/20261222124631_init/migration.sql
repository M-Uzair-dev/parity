-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('reading', 'needs_review', 'active', 'failed');

-- CreateEnum
CREATE TYPE "FileKind" AS ENUM ('base', 'amendment');

-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('reading', 'read', 'failed');

-- CreateEnum
CREATE TYPE "RuleStatus" AS ENUM ('ready', 'needs_answer', 'unsupported');

-- CreateEnum
CREATE TYPE "BillStatus" AS ENUM ('checking', 'needs_labels', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "FindingReason" AS ENUM ('wrong_price', 'wrong_quantity', 'duplicate', 'no_contract_basis', 'cannot_check');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('drafting', 'draft_ready', 'waiting_for_vendor', 'reviewing_reply', 'waiting_for_credit', 'closed');

-- CreateEnum
CREATE TYPE "DraftSource" AS ENUM ('agent', 'rewrite', 'manual', 'template');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('sent', 'reply');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT,
    "isGuest" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "billColumns" JSONB NOT NULL DEFAULT '{}',
    "orderColumns" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'reading',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractFile" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "kind" "FileKind" NOT NULL,
    "name" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "pages" JSONB NOT NULL DEFAULT '[]',
    "status" "FileStatus" NOT NULL DEFAULT 'reading',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rule" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "fileId" TEXT,
    "position" INTEGER NOT NULL,
    "charge" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "terms" JSONB,
    "effectiveFrom" TEXT,
    "effectiveTo" TEXT,
    "sourceQuote" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "status" "RuleStatus" NOT NULL,
    "problem" TEXT,
    "question" JSONB,
    "answer" TEXT,
    "edited" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabelMapping" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "charge" TEXT,

    CONSTRAINT "LabelMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bill" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "status" "BillStatus" NOT NULL DEFAULT 'checking',
    "error" TEXT,
    "fileName" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "ordersName" TEXT,
    "suggestions" JSONB NOT NULL DEFAULT '{}',
    "billed" BIGINT NOT NULL DEFAULT 0,
    "overcharged" BIGINT NOT NULL DEFAULT 0,
    "undercharged" BIGINT NOT NULL DEFAULT 0,
    "needsReview" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillLine" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "orderId" TEXT,
    "serviceDate" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "total" BIGINT NOT NULL,

    CONSTRAINT "BillLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "billId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "items" INTEGER NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("billId","orderId")
);

-- CreateTable
CREATE TABLE "Finding" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "ruleId" TEXT,
    "reason" "FindingReason" NOT NULL,
    "expected" BIGINT,
    "difference" BIGINT,
    "calculation" TEXT NOT NULL,
    "excluded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'drafting',
    "agreed" BIGINT,
    "recovered" BIGINT NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "remindAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Draft" (
    "id" TEXT NOT NULL,
    "disputeId" TEXT NOT NULL,
    "eventId" TEXT,
    "source" "DraftSource" NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Draft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "disputeId" TEXT NOT NULL,
    "kind" "MessageKind" NOT NULL,
    "body" TEXT NOT NULL,
    "reading" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "disputeId" TEXT,
    "text" TEXT NOT NULL,
    "href" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_userId_name_key" ON "Vendor"("userId", "name");

-- CreateIndex
CREATE INDEX "Contract_userId_idx" ON "Contract"("userId");

-- CreateIndex
CREATE INDEX "ContractFile_contractId_idx" ON "ContractFile"("contractId");

-- CreateIndex
CREATE INDEX "Rule_contractId_idx" ON "Rule"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "LabelMapping_vendorId_label_key" ON "LabelMapping"("vendorId", "label");

-- CreateIndex
CREATE INDEX "Bill_userId_idx" ON "Bill"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_vendorId_number_key" ON "Bill"("vendorId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "BillLine_billId_position_key" ON "BillLine"("billId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Finding_lineId_key" ON "Finding"("lineId");

-- CreateIndex
CREATE UNIQUE INDEX "Dispute_billId_key" ON "Dispute"("billId");

-- CreateIndex
CREATE INDEX "Dispute_userId_status_idx" ON "Dispute"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Draft_eventId_key" ON "Draft"("eventId");

-- CreateIndex
CREATE INDEX "Draft_disputeId_createdAt_idx" ON "Draft"("disputeId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_disputeId_createdAt_idx" ON "Message"("disputeId", "createdAt");

-- CreateIndex
CREATE INDEX "Event_userId_createdAt_idx" ON "Event"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Vendor" ADD CONSTRAINT "Vendor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractFile" ADD CONSTRAINT "ContractFile_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "ContractFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabelMapping" ADD CONSTRAINT "LabelMapping_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillLine" ADD CONSTRAINT "BillLine_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "BillLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;
