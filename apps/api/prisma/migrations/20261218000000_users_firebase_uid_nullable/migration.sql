-- WhatsApp login codes: someone who signs up with a WhatsApp code has no Firebase account until
-- a later SMS sign-in links one. The unique index stays (Postgres allows many NULLs under it).

-- AlterTable
ALTER TABLE "users" ALTER COLUMN "firebase_uid" DROP NOT NULL;
