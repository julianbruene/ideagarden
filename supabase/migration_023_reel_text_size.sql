-- ============================================================
-- Migration 023 — Studio: adjustable text size per reel
-- ============================================================

ALTER TABLE reels
  ADD COLUMN IF NOT EXISTS text_size TEXT NOT NULL DEFAULT 'm';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reels_text_size_check') THEN
    ALTER TABLE reels ADD CONSTRAINT reels_text_size_check CHECK (text_size IN ('s','m','l'));
  END IF;
END $$;
