-- The starting categories. Without them nobody can open a shop: only the local seed had them, so
-- a new server started empty. Same list as prisma/seed.ts; anything already there is kept.
INSERT INTO "categories" ("id", "slug", "name_en", "name_ta", "position", "requires_fssai", "created_at", "updated_at") VALUES
  (gen_random_uuid(), 'cakes', 'Cakes and bakes', 'கேக் மற்றும் பேக்கரி', 0, true, now(), now()),
  (gen_random_uuid(), 'terracotta', 'Terracotta', 'சுடுமண்', 1, false, now(), now()),
  (gen_random_uuid(), 'jewellery', 'Jewellery', 'நகைகள்', 2, false, now(), now()),
  (gen_random_uuid(), 'henna', 'Henna', 'மருதாணி', 3, false, now(), now()),
  (gen_random_uuid(), 'plants', 'Plants', 'செடிகள்', 4, false, now(), now())
ON CONFLICT ("slug") DO NOTHING;
