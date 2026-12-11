// Starts a Stripe payment for a pack of helper questions, for the signed-in person.
//
// POST (no body needed, must be signed in). Answers: { url } to open Stripe's payment page,
// or { error: 'sign_in' | 'not_configured' | 'server' }.
// GET answers { questions, cents, currency } so the app can show the price.
//
// Deploy with "Verify JWT" turned OFF; the function checks who is signed in itself.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   STRIPE_SECRET_KEY      required. From dashboard.stripe.com > Developers > API keys (starts with sk_).
//   HELPER_PACK_QUESTIONS  optional. Questions in one pack. Default 50.
//   HELPER_PACK_CENTS      optional. Price of one pack in cents. Default 600 ($6.00).
//   HELPER_PACK_CURRENCY   optional. Default usd.
//   HELPER_SITE_URL        optional. Where Stripe sends people back to. Default https://navasmarcor.github.io/React-app
//
// The stripe-webhook function adds the questions once Stripe confirms the payment.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const QUESTIONS = Number(Deno.env.get('HELPER_PACK_QUESTIONS') ?? 50);
const CENTS = Number(Deno.env.get('HELPER_PACK_CENTS') ?? 600);
const CURRENCY = (Deno.env.get('HELPER_PACK_CURRENCY') ?? 'usd').toLowerCase();
const SITE = (Deno.env.get('HELPER_SITE_URL') ?? 'https://navasmarcor.github.io/React-app').replace(/\/$/, '');

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method === 'GET') return json({ questions: QUESTIONS, cents: CENTS, currency: CURRENCY });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!stripeKey) {
    console.error('The STRIPE_SECRET_KEY secret is missing. Add it under Edge Functions > Secrets.');
    return json({ error: 'not_configured' }, 503);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const auth = req.headers.get('Authorization') ?? '';
  const { data } = auth.startsWith('Bearer ')
    ? await admin.auth.getUser(auth.slice(7)).catch(() => ({ data: { user: null } }))
    : { data: { user: null } };
  const user = data.user;
  if (!user) return json({ error: 'sign_in' }, 401);

  const form = new URLSearchParams({
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(CENTS),
    'line_items[0][price_data][product_data][name]': `${QUESTIONS} questions for Dash, the React App helper`,
    client_reference_id: user.id,
    'metadata[user_id]': user.id,
    'metadata[questions]': String(QUESTIONS),
    success_url: `${SITE}/home?pack=done`,
    cancel_url: `${SITE}/home?pack=cancelled`,
  });
  if (user.email) form.set('customer_email', user.email);

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${stripeKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const session = await res.json().catch(() => ({}));
  if (!res.ok || typeof session.url !== 'string') {
    console.error('Stripe could not start a payment', res.status, session?.error?.message);
    return json({ error: res.status === 401 ? 'not_configured' : 'server' }, 502);
  }
  return json({ url: session.url });
});
