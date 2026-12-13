-- ============================================================
-- Migration 022 — Studio (typing reels)
-- A reel: a header (place, date, number, title) and a text that is
-- typed onto white paper under a webcam image and recorded as video.
-- Separate from projects on purpose.
-- ============================================================

CREATE TABLE IF NOT EXISTS reels (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  number      INTEGER     NOT NULL,
  place       TEXT        NOT NULL DEFAULT '',
  date_label  TEXT        NOT NULL DEFAULT '',
  title       TEXT        NOT NULL DEFAULT '',
  content     TEXT        NOT NULL DEFAULT '',
  font        TEXT        NOT NULL DEFAULT 'serif',
  camera      BOOLEAN     NOT NULL DEFAULT TRUE,
  mic         BOOLEAN     NOT NULL DEFAULT FALSE,
  key_sound   BOOLEAN     NOT NULL DEFAULT TRUE,
  speed       TEXT        NOT NULL DEFAULT 'natural',
  status      TEXT        NOT NULL DEFAULT 'draft',
  recorded_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT reels_font_check   CHECK (font IN ('serif','mono')),
  CONSTRAINT reels_speed_check  CHECK (speed IN ('slow','natural','fast')),
  CONSTRAINT reels_status_check CHECK (status IN ('draft','recorded'))
);

ALTER TABLE reels ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reels' AND policyname = 'reels: owner full access') THEN
    CREATE POLICY "reels: owner full access"
      ON reels FOR ALL
      USING  (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS reels_user_number_idx ON reels (user_id, number DESC);
