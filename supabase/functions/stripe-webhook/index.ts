// Stripe calls this when someone finishes paying for a pack of helper questions, and it adds the
// questions to their account. Each payment is counted once, even if Stripe reports it twice.
//
// Deploy with "Verify JWT" turned OFF: Stripe can't sign in. Instead every call is checked with
// Stripe's signature, so nobody else can add questions.
//
// Setup: in dashboard.stripe.com > Developers > Webhooks, add an endpoint with this function's URL
// (https://<project>.supabase.co/functions/v1/stripe-webhook) and the events
// checkout.session.completed and checkout.session.async_payment_succeeded.
// Then copy its signing secret (starts with whsec_) into the secret STRIPE_WEBHOOK_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

/** Stripe signatures older than this are refused, so an old message can't be replayed. */
const TOLERANCE_S = 300;

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks the Stripe-Signature header: "t=<time>,v1=<hmac>[,v1=...]". */
export async function stripeSignatureOk(payload: string, header: string, secret: string, nowS = Date.now() / 1000) {
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || !/^\d+$/.test(t) || Math.abs(nowS - Number(t)) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  return sigs.some((s) => sameText(s, expected));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret) {
    console.error('The STRIPE_WEBHOOK_SECRET secret is missing. Add it under Edge Functions > Secrets.');
    return new Response('not configured', { status: 503 });
  }

  const payload = await req.text();
  if (!(await stripeSignatureOk(payload, req.headers.get('Stripe-Signature') ?? '', secret))) {
    return new Response('bad signature', { status: 400 });
  }

  const event = JSON.parse(payload);
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return new Response('ignored');
  }
  const session = event.data?.object ?? {};
  // Some payment methods finish later; async_payment_succeeded arrives then.
  if (session.payment_status !== 'paid') return new Response('not paid yet');

  const userId = session.metadata?.user_id ?? session.client_reference_id;
  const questions = Number(session.metadata?.questions);
  if (!userId || !Number.isInteger(questions) || questions <= 0) {
    console.error('Stripe payment without a user or pack size', session.id);
    return new Response('ignored');
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { error } = await admin.rpc('helper_add_pack', {
    p_id: session.id,
    p_user: userId,
    p_questions: questions,
    p_cents: session.amount_total ?? 0,
    p_currency: session.currency ?? '',
  });
  if (error) {
    // A 500 makes Stripe try again later.
    console.error('Could not add the pack. Has supabase/migrations/0005_helper_credits.sql been run?', error);
    return new Response('error', { status: 500 });
  }
  return new Response('ok');
});
