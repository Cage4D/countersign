-- CreateTable
CREATE TABLE "SessionEpoch" (
    "admin" TEXT NOT NULL,
    "epoch" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionEpoch_pkey" PRIMARY KEY ("admin")
);
