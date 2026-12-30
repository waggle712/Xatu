-- The hash of the secret a phone sent when it renewed this login. Only that phone may ask again
-- when the answer was lost on the way. Empty for logins renewed before this, and by older apps.
ALTER TABLE "sessions" ADD COLUMN "renewal_key_hash" TEXT;
