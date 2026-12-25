-- One collection per photo: when staff take a collection down, its photo goes with it for certain.
CREATE UNIQUE INDEX "collections_photo_media_id_key" ON "collections"("photo_media_id");
