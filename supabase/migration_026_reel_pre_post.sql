-- ============================================================
-- Migration 026 — Studio: seconds recorded before typing starts
-- (pre_s) and after the text is done (post_s)
-- ============================================================

ALTER TABLE reels
  ADD COLUMN IF NOT EXISTS pre_s  REAL NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS post_s REAL NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reels_pre_post_check') THEN
    ALTER TABLE reels ADD CONSTRAINT reels_pre_post_check
      CHECK (pre_s BETWEEN 0 AND 10 AND post_s BETWEEN 0 AND 10);
  END IF;
END $$;
