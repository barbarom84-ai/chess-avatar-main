/*
  # Atomic coach quota

  `consume_coach_quota` reserves one coach call for (user, day) in a single statement,
  so parallel requests can no longer all pass a read-then-write check.
  Returns the new count, or -1 when the limit is already reached.
  `refund_coach_quota` gives the reservation back when the OpenAI call fails.
  Both are callable only with the service role.
*/

CREATE OR REPLACE FUNCTION public.consume_coach_quota(p_user_id uuid, p_day date, p_limit integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_limit <= 0 THEN
    RETURN -1;
  END IF;

  INSERT INTO coach_usage (user_id, day, count, updated_at)
  VALUES (p_user_id, p_day, 1, now())
  ON CONFLICT (user_id, day) DO UPDATE
    SET count = coach_usage.count + 1,
        updated_at = now()
    WHERE coach_usage.count < p_limit
  RETURNING count INTO v_count;

  RETURN COALESCE(v_count, -1);
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_coach_quota(p_user_id uuid, p_day date)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE coach_usage
  SET count = GREATEST(count - 1, 0), updated_at = now()
  WHERE user_id = p_user_id AND day = p_day;
$$;

REVOKE ALL ON FUNCTION public.consume_coach_quota(uuid, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_coach_quota(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_coach_quota(uuid, date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_coach_quota(uuid, date) TO service_role;
