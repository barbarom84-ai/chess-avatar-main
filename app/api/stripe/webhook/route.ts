import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStripe } from '@/lib/stripe';
import { createServiceSupabase } from '@/lib/supabase-service';

const PG_UNIQUE_VIOLATION = '23505';
const PG_UNDEFINED_TABLE = '42P01';

/** Plans that a Stripe payment must never overwrite (granted manually). */
const PROTECTED_PLANS = new Set(['super']);

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

/** Returns false when this event id was already processed. */
async function claimEvent(admin: SupabaseClient, event: Stripe.Event): Promise<boolean> {
  const { error } = await admin
    .from('stripe_webhook_events')
    .insert({ id: event.id, type: event.type });
  if (!error) return true;
  if (error.code === PG_UNIQUE_VIOLATION) return false;
  if (error.code === PG_UNDEFINED_TABLE) {
    console.warn('stripe_webhook_events table missing: idempotency disabled');
    return true;
  }
  throw new Error(`stripe_webhook_events insert failed: ${error.message}`);
}

async function releaseEvent(admin: SupabaseClient, eventId: string): Promise<void> {
  await admin.from('stripe_webhook_events').delete().eq('id', eventId);
}

async function activatePremium(admin: SupabaseClient, session: Stripe.Checkout.Session): Promise<void> {
  const userId = session.metadata?.userId;
  if (!userId) {
    // Permanent problem: retrying the delivery would not help.
    console.error('No userId in session metadata', session.id);
    return;
  }
  if (session.payment_status !== 'paid') return;

  const { data: existing, error: readError } = await admin
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(`subscriptions read failed: ${readError.message}`);

  const currentPlan = typeof existing?.plan === 'string' ? existing.plan : null;
  const plan = currentPlan && PROTECTED_PLANS.has(currentPlan) ? currentPlan : 'premium';

  const { error } = await admin.from('subscriptions').upsert(
    {
      user_id: userId,
      stripe_customer_id: idOf(session.customer),
      stripe_payment_id: idOf(session.payment_intent),
      plan,
      status: 'active',
      currency: session.metadata?.currency || 'eur',
      amount_paid: session.amount_total ?? 0,
      paid_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) throw new Error(`subscriptions upsert failed: ${error.message}`);
  console.log(`Premium activated for user ${userId}`);
}

async function revokeRefunded(admin: SupabaseClient, charge: Stripe.Charge): Promise<void> {
  const paymentIntent = idOf(charge.payment_intent);
  if (!paymentIntent || !charge.refunded) return;
  const { error } = await admin
    .from('subscriptions')
    .update({ status: 'inactive' })
    .eq('stripe_payment_id', paymentIntent)
    .neq('plan', 'super');
  if (error) throw new Error(`subscriptions refund update failed: ${error.message}`);
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');
  if (!sig) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const admin = createServiceSupabase();
  if (!webhookSecret || !admin) {
    console.error('Stripe webhook not configured (secret or service role missing)');
    return NextResponse.json({ error: 'Not configured' }, { status: 500 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Webhook signature verification failed:', msg);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  const handled =
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded' ||
    event.type === 'charge.refunded';
  if (!handled) {
    return NextResponse.json({ received: true });
  }

  let claimed: boolean;
  try {
    claimed = await claimEvent(admin, event);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
  if (!claimed) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    if (event.type === 'charge.refunded') {
      await revokeRefunded(admin, event.data.object as Stripe.Charge);
    } else {
      await activatePremium(admin, event.data.object as Stripe.Checkout.Session);
    }
  } catch (err) {
    console.error('Stripe webhook processing error:', err);
    // Let Stripe retry: forget the claim so the next delivery is processed.
    await releaseEvent(admin, event.id);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
