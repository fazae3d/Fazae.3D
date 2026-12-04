-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "readyPhotoPaths" TEXT[] DEFAULT ARRAY[]::TEXT[];
