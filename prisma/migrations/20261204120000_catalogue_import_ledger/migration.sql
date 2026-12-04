CREATE TABLE "CatalogueImport" (
    "version" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CatalogueImport_pkey" PRIMARY KEY ("version")
);
