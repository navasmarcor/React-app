import { FunctionsHttpError } from '@supabase/supabase-js';

import { HELPER_FUNCTION } from './config';
import type { Lang } from './i18n';
import { supabase } from './supabase';

export type HelperTurn = { role: 'user' | 'assistant'; text: string };

export type HelperError = 'daily_limit' | 'slow_down' | 'busy' | 'not_configured' | 'no_answer' | 'network';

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
export async function askHelper(messages: HelperTurn[], lang: Lang, screen: string): Promise<{ reply: string } | { error: HelperError }> {
  const { data, error } = await supabase.functions.invoke(HELPER_FUNCTION, { body: { messages, lang, screen } });
  if (!error && typeof data?.reply === 'string') return { reply: data.reply };
  if (error instanceof FunctionsHttpError) {
    const out = await error.context.json().catch(() => ({}));
    const known: HelperError[] = ['daily_limit', 'slow_down', 'busy', 'not_configured', 'no_answer'];
    if (known.includes(out?.error)) return { error: out.error };
  }
  return { error: 'network' };
}
