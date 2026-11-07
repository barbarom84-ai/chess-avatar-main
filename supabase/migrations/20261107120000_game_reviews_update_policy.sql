/*
  Ensure game_reviews exists (some projects never applied 20260425100000),
  and add UPDATE RLS so upsert(onConflict) can refresh a cached review.
*/

CREATE TABLE IF NOT EXISTS public.game_reviews (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  pgn_hash TEXT NOT NULL,
  result JSONB NOT NULL,
  depth INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, pgn_hash, depth)
);

CREATE INDEX IF NOT EXISTS idx_game_reviews_user_id ON public.game_reviews(user_id);
CREATE INDEX IF NOT EXISTS idx_game_reviews_lookup ON public.game_reviews(user_id, pgn_hash, depth);

ALTER TABLE public.game_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own game reviews" ON public.game_reviews;
CREATE POLICY "Users can view own game reviews"
  ON public.game_reviews FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own game reviews" ON public.game_reviews;
CREATE POLICY "Users can insert own game reviews"
  ON public.game_reviews FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own game reviews" ON public.game_reviews;
CREATE POLICY "Users can update own game reviews"
  ON public.game_reviews FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own game reviews" ON public.game_reviews;
CREATE POLICY "Users can delete own game reviews"
  ON public.game_reviews FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_reviews TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_reviews TO service_role;
