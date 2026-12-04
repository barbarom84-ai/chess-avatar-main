/*
  # PvP RLS hardening + query indexes

  1. Security
    - Players could write their own league standings (rating, wins...) through the
      "Users can upsert own standings" policy. Standings are now read-only for clients;
      only the service role writes them.
    - Tournament creators could update every column (status, max_players...) and players
      could insert themselves with an arbitrary score/seed. Column-level grants now limit
      clients to the fields the app actually sends.

  2. Indexes
    - Player history (`account-stats-server`): status + updated_at per side, OR-ed by the planner.
    - Open lobbies (`/api/pvp/games`): waiting games without an opponent, newest first.
    - Timeout sweep (`pvp-timeout-sweep`): playing games ordered by updated_at.
    - Activity per user ordered by date.
*/

DROP POLICY IF EXISTS "Users can upsert own standings" ON pvp_league_standings;
REVOKE INSERT, UPDATE, DELETE ON pvp_league_standings FROM authenticated;
GRANT SELECT ON pvp_league_standings TO authenticated;

REVOKE INSERT, UPDATE ON pvp_tournaments FROM authenticated;
GRANT INSERT (name, description, max_players, time_control_ms, increment_ms, created_by, starts_at)
  ON pvp_tournaments TO authenticated;
GRANT UPDATE (name, description, starts_at) ON pvp_tournaments TO authenticated;

DROP POLICY IF EXISTS "Creator can update own tournaments" ON pvp_tournaments;
CREATE POLICY "Creator can update own tournaments"
  ON pvp_tournaments FOR UPDATE TO authenticated
  USING (auth.uid() = created_by)
  WITH CHECK (auth.uid() = created_by);

REVOKE INSERT ON pvp_tournament_players FROM authenticated;
GRANT INSERT (tournament_id, user_id, display_name) ON pvp_tournament_players TO authenticated;

CREATE INDEX IF NOT EXISTS pvp_games_white_status_updated_idx
  ON public.pvp_games (white_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS pvp_games_black_status_updated_idx
  ON public.pvp_games (black_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS pvp_games_open_lobbies_idx
  ON public.pvp_games (created_at DESC)
  WHERE status = 'waiting' AND black_user_id IS NULL;
CREATE INDEX IF NOT EXISTS pvp_games_playing_updated_idx
  ON public.pvp_games (updated_at)
  WHERE status = 'playing';

CREATE INDEX IF NOT EXISTS activity_events_user_created_idx
  ON public.activity_events (user_id, created_at DESC);
