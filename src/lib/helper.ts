import { Platform } from 'react-native';
import { FunctionsHttpError } from '@supabase/supabase-js';

import { HELPER_FUNCTION } from './config';
import type { Lang } from './i18n';
import { supabase } from './supabase';

export type HelperTurn = { role: 'user' | 'assistant'; text: string };

export type HelperError = 'daily_limit' | 'slow_down' | 'busy' | 'not_configured' | 'no_answer' | 'network' | 'unreachable';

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
    const status: number = error.context.status;
    const out = await error.context.json().catch(() => ({}));
    const known: HelperError[] = ['daily_limit', 'slow_down', 'busy', 'not_configured', 'no_answer'];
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
