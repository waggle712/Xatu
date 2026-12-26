-- A signature belongs to one version of a release's text, not only to its commit.
ALTER TABLE "eng_releases" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "eng_signatures" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;
