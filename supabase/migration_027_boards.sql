-- ============================================================
-- Migration 027 — Boards (moodboards)
-- A board is a free canvas; its items (images, headings, notes,
-- colour palettes, dividers) sit at x/y in board coordinates.
-- Images live in the public node-images bucket under
-- <user_id>/boards/<board_id>/…
-- ============================================================

CREATE TABLE IF NOT EXISTS boards (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL DEFAULT '',
  -- last view (pan/zoom) so a board opens where you left it
  view_x      REAL        NOT NULL DEFAULT 0,
  view_y      REAL        NOT NULL DEFAULT 0,
  view_zoom   REAL        NOT NULL DEFAULT 1,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS board_items (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id    UUID        NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        TEXT        NOT NULL,
  x           REAL        NOT NULL DEFAULT 0,
  y           REAL        NOT NULL DEFAULT 0,
  w           REAL        NOT NULL DEFAULT 240,
  h           REAL        NOT NULL DEFAULT 160,
  z           INTEGER     NOT NULL DEFAULT 0,
  data        JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT board_items_kind_check CHECK (kind IN ('image','heading','note','palette','divider'))
);

ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'boards' AND policyname = 'boards: owner full access') THEN
    CREATE POLICY "boards: owner full access"
      ON boards FOR ALL
      USING  (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'board_items' AND policyname = 'board_items: owner full access') THEN
    CREATE POLICY "board_items: owner full access"
      ON board_items FOR ALL
      USING  (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS boards_user_updated_idx ON boards (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS board_items_board_idx ON board_items (board_id);
