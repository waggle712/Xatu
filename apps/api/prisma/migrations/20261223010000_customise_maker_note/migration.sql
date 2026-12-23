-- What was agreed on a paid order never changes. Two clearings are allowed, both for account
-- deletion: all of it (the buyer's words), or only the maker's note.
CREATE OR REPLACE FUNCTION order_items_customisation_fixed() RETURNS trigger AS $$
BEGIN
  IF NEW."customisation" IS NOT NULL
     AND NEW."customisation" IS DISTINCT FROM OLD."customisation"
     AND NEW."customisation" IS DISTINCT FROM jsonb_set(OLD."customisation", '{makerNote}', 'null') THEN
    RAISE EXCEPTION 'order_items.customisation never changes once the order is made';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
