-- ============================================================
-- Migration 025 — Studio: text size and typing tempo as free values
--   text_px  font size in reel pixels (was text_size s/m/l)
--   type_ms  base delay per keystroke in ms (was speed slow/natural/fast)
-- The old columns stay for now; existing reels keep their look.
-- ============================================================

ALTER TABLE reels
  ADD COLUMN IF NOT EXISTS text_px REAL NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS type_ms REAL NOT NULL DEFAULT 78;

UPDATE reels SET
  text_px = CASE text_size WHEN 's' THEN 34 WHEN 'l' THEN 46 ELSE 40 END,
  type_ms = CASE speed WHEN 'slow' THEN 125 WHEN 'fast' THEN 42 ELSE 78 END;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reels_sliders_check') THEN
    ALTER TABLE reels ADD CONSTRAINT reels_sliders_check
      CHECK (text_px BETWEEN 24 AND 64 AND type_ms BETWEEN 20 AND 200);
  END IF;
END $$;
