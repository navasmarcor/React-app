import { Platform } from 'react-native';
import { FunctionsHttpError } from '@supabase/supabase-js';

import { CHECKOUT_FUNCTION, HELPER_FUNCTION } from './config';
import type { Lang } from './i18n';
import { supabase } from './supabase';

export type HelperTurn = { role: 'user' | 'assistant'; text: string };

export type HelperError = 'daily_limit' | 'slow_down' | 'busy' | 'not_configured' | 'no_answer' | 'network' | 'unreachable' | 'need_pack';

/** How many questions the signed-in person has left: free ones, then ones they bought. Null when unknown. */
export type HelperLeft = { free: number | null; paid: number | null };

/** Which screen the helper was opened from, so its answers can start from there. */
export function helperScreen(path: string) {
  if (path.startsWith('/p/')) return 'coach-page';
  const name = path.replace(/^\//, '').split('/')[0];
  return ['sign-up', 'log-in', 'new-password', 'home', 'profile', 'schools', 'advice', 'email'].includes(name) ? name : '';
}

/**
 * Asks the helper. The question goes to our own server function, which calls Claude,
 * so the Claude API key never ships inside the app.
 */
export async function askHelper(messages: HelperTurn[], lang: Lang, screen: string): Promise<{ reply: string; left: HelperLeft } | { error: HelperError }> {
  const { data, error } = await supabase.functions.invoke(HELPER_FUNCTION, { body: { messages, lang, screen } });
  if (!error && typeof data?.reply === 'string') {
    const n = (v: unknown) => (typeof v === 'number' ? v : null);
    return { reply: data.reply, left: { free: n(data.freeLeft), paid: n(data.paidLeft) } };
  }
  if (error instanceof FunctionsHttpError) {
    const status: number = error.context.status;
    const out = await error.context.json().catch(() => ({}));
    const known: HelperError[] = ['daily_limit', 'slow_down', 'busy', 'not_configured', 'no_answer', 'need_pack'];
    if (known.includes(out?.error)) return { error: out.error };
    console.warn(`[helper] ${HELPER_FUNCTION} answered ${status}`, out);
    // 404: the function isn't deployed. 401/403: it was deployed with Verify JWT on.
    // Both are setup problems, not the person's connection.
    if (status === 404 || status === 401 || status === 403) return { error: 'not_configured' };
    return { error: 'busy' };
  }
  if (error) console.warn(`[helper] could not reach ${HELPER_FUNCTION}`, error);
  // Only blame the connection when the device really is offline.
  const offline = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;
  return { error: offline ? 'network' : 'unreachable' };
}

export type Pack = { questions: number; cents: number; currency: string };

/** The size and price of one pack of helper questions, as set on the server. */
export async function packPrice(): Promise<Pack | null> {
  const { data, error } = await supabase.functions.invoke(CHECKOUT_FUNCTION, { method: 'GET' });
  if (error || typeof data?.questions !== 'number' || typeof data?.cents !== 'number') return null;
  return { questions: data.questions, cents: data.cents, currency: String(data.currency ?? 'usd') };
}

/** Starts a Stripe payment for one pack. Returns Stripe's payment page address to open. */
export async function startPackCheckout(): Promise<{ url: string } | { error: 'sign_in' | 'failed' }> {
  const { data, error } = await supabase.functions.invoke(CHECKOUT_FUNCTION, { body: {} });
  if (!error && typeof data?.url === 'string' && data.url.startsWith('https://checkout.stripe.com/')) return { url: data.url };
  if (error instanceof FunctionsHttpError && error.context.status === 401) return { error: 'sign_in' };
  if (error) console.warn(`[helper] could not start a payment`, error);
  return { error: 'failed' };
}

/** "$6.00" style price for a pack. */
export function packCost(pack: Pack, lang: string) {
  return new Intl.NumberFormat(lang, { style: 'currency', currency: pack.currency.toUpperCase() }).format(pack.cents / 100);
}
