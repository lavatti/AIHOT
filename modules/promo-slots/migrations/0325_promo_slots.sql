CREATE TABLE IF NOT EXISTS promo_slots (
  slot_number INT PRIMARY KEY CHECK (slot_number BETWEEN 1 AND 3),
  enabled BOOLEAN NOT NULL DEFAULT false,
  badge TEXT NOT NULL DEFAULT 'Featured',
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'all' CHECK (locale IN ('all', 'en', 'ru', 'zh')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
