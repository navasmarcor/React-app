/**
 * Public settings for the app. The Supabase publishable key is meant to ship inside the app;
 * what each user can read or change is enforced by the database rules in supabase/migrations.
 * Never put the secret or service_role key here.
 */
export const SUPABASE_URL = 'https://wvsedwlezvvwtogugmtn.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AGpaGV50BDGru-hciiGHBQ_jTW-KUPO';

/** Where the web version of the app lives. Coach links point here. */
export const SITE_URL = 'https://navasmarcor.github.io/React-app';

/**
 * The address (slug) of the Supabase Edge Function that sends coach emails, as shown in its URL
 * under Supabase > Edge Functions. Its display name there is send-coach-emails.
 */
export const SEND_FUNCTION = 'clever-endpoint';

/**
 * The address (slug) of the Supabase Edge Function that handles counselor confirmations and
 * transcript links, as shown in its URL under Supabase > Edge Functions. Its source is verify-academics.
 */
export const VERIFY_FUNCTION = 'verify-academics';

/**
 * The address (slug) of the Supabase Edge Function behind the in-app helper chat, as shown in its URL
 * under Supabase > Edge Functions. Its source is app-helper.
 */
export const HELPER_FUNCTION = 'app-helper';

/**
 * The address (slug) of the Supabase Edge Function that starts a Stripe payment for a pack of helper
 * questions. Its source is helper-checkout.
 */
export const CHECKOUT_FUNCTION = 'helper-checkout';
