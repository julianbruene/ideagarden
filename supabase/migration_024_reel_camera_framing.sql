-- ============================================================
-- Migration 024 — Studio: camera framing per reel
--   cam_height  share of the reel the camera takes (s 30 %, m 40 %, l 50 %)
--   cam_zoom    digital zoom, 1 = fill the area
--   cam_x/cam_y focus point of the crop, 0..1 (0.5 = centred)
-- ============================================================

ALTER TABLE reels
  ADD COLUMN IF NOT EXISTS cam_height TEXT NOT NULL DEFAULT 'm',
  ADD COLUMN IF NOT EXISTS cam_zoom   REAL NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cam_x      REAL NOT NULL DEFAULT 0.5,
  ADD COLUMN IF NOT EXISTS cam_y      REAL NOT NULL DEFAULT 0.5;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reels_cam_height_check') THEN
    ALTER TABLE reels ADD CONSTRAINT reels_cam_height_check CHECK (cam_height IN ('s','m','l'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reels_cam_framing_check') THEN
    ALTER TABLE reels ADD CONSTRAINT reels_cam_framing_check
      CHECK (cam_zoom BETWEEN 1 AND 3 AND cam_x BETWEEN 0 AND 1 AND cam_y BETWEEN 0 AND 1);
  END IF;
END $$;
