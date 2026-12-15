-- Each side's chat block is independent: two flags instead of one blocked_by column.
ALTER TABLE "chat_blocks" ADD COLUMN "blocked_by_seller" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "blocked_by_buyer" BOOLEAN NOT NULL DEFAULT false;

UPDATE "chat_blocks" SET "blocked_by_seller" = true WHERE "blocked_by" = 'seller';
UPDATE "chat_blocks" SET "blocked_by_buyer" = true WHERE "blocked_by" = 'buyer';

ALTER TABLE "chat_blocks" DROP COLUMN "blocked_by";
