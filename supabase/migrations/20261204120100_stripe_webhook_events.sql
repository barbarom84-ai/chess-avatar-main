/*
  # Stripe webhook idempotency

  Stripe retries webhooks and may deliver an event more than once.
  The webhook inserts the event id first; a unique violation means it was already handled.
  Only the service role touches this table (RLS on, no policies).
*/

CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE stripe_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE stripe_webhook_events FROM anon, authenticated;
GRANT ALL ON TABLE stripe_webhook_events TO service_role;

CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_payment_id
  ON subscriptions(stripe_payment_id);
