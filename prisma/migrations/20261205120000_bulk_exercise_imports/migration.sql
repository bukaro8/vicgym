-- CreateTable
CREATE TABLE "BulkExerciseImport" (
    "id" UUID NOT NULL,
    "packageHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "manifest" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BulkExerciseImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulkExerciseImportItem" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "sourceId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "preview" JSONB NOT NULL,
    "imageAssetId" UUID,
    "videoAssetId" UUID,
    "result" JSONB,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BulkExerciseImportItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulkExerciseSource" (
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "exerciseId" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "contentHash" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulkExerciseSource_pkey" PRIMARY KEY ("source","sourceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "BulkExerciseImport_packageHash_key" ON "BulkExerciseImport"("packageHash");

-- CreateIndex
CREATE INDEX "BulkExerciseImportItem_batchId_status_idx" ON "BulkExerciseImportItem"("batchId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BulkExerciseImportItem_batchId_sourceId_key" ON "BulkExerciseImportItem"("batchId", "sourceId");

-- AddForeignKey
ALTER TABLE "BulkExerciseImportItem" ADD CONSTRAINT "BulkExerciseImportItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "BulkExerciseImport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BulkExerciseImportItem" ADD CONSTRAINT "BulkExerciseImportItem_imageAssetId_fkey" FOREIGN KEY ("imageAssetId") REFERENCES "CatalogueAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BulkExerciseImportItem" ADD CONSTRAINT "BulkExerciseImportItem_videoAssetId_fkey" FOREIGN KEY ("videoAssetId") REFERENCES "CatalogueAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
