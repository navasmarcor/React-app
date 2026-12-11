// The in-app helper: a small chat that answers questions about how to use React App.
//
// POST JSON: { messages: [{ role: 'user' | 'assistant', text: string }], lang: 'en' | 'es' | 'fr', screen?: string }
// Answers:   { reply: string, freeLeft: number | null, paidLeft: number | null }   or   { error: string }
//            ("need_pack" means a signed-in person has used their free questions and has no bought ones left)
//
// Anyone can use it: signed-in athletes and parents, people on the sign-up or log-in screens, and
// coaches opening a profile link. Each account gets HELPER_FREE free questions in total; after that each
// question uses one from a pack bought through the helper-checkout function. Visitors who are not signed in
// get GUEST_DAILY questions a day. Deploy with "Verify JWT" turned OFF
// (Supabase > Edge Functions > app-helper > Details); the function checks who is signed in itself.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   ANTHROPIC_API_KEY  required. From platform.claude.com > API keys.
//   HELPER_MODEL       optional. The Claude model to use. Default claude-opus-5-5.
//   HELPER_DAILY_CAP   optional. Most FREE questions for the whole app in 24 hours. Default 200.
//   HELPER_FREE        optional. Free questions each account gets in total. Default 6.
//
// The API key stays here on the server. It never ships inside the app.
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

/** Free questions each account gets, in total. After that they buy a pack. */
const FREE = Math.max(0, Number(Deno.env.get('HELPER_FREE') ?? 6));
/** Most questions one signed-in person can ask in 24 hours, even with bought questions. */
const USER_DAILY = 60;
/** Most questions one visitor who is not signed in (for example a coach) can ask in 24 hours. */
const GUEST_DAILY = 3;
/** Most questions anyone can ask in one minute, to stop rapid-fire tapping. */
const PER_MINUTE = 5;
/** Most free questions the whole app can give in 24 hours. This caps what free questions cost each day. */
const APP_DAILY = Number(Deno.env.get('HELPER_DAILY_CAP') ?? 200);

/** Limits on what the app sends, so one request can't be huge. */
const MAX_TURNS = 16;
const MAX_CHARS = 1200;

const MODEL = Deno.env.get('HELPER_MODEL') || 'claude-opus-5-5';
/** Models that support Anthropic's automatic safety fallback. */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2']);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Everything the helper knows about the app. Keep it in step with the app when screens change. */
const GUIDE = `You are Dash, the React App helper: a friendly 8-bit bunny in a blue headband and a red race bib who lives in the corner of React App. You help people who are stuck using the app.

The help button (bottom right) always opens this chat. Dash hops back and forth along the bottom of the athlete's screens, and every few minutes, when someone has not tapped for a while, he stops to ask if they need a hand. Now and then he does little things to feel alive: eats a carrot, naps, squeaks, looks around, spins, dances, stretches or sends hearts. The first time someone signs in, a glowing light floats on the screen; tapping it makes Dash pop out and say hello. To stop that, they choose "Only the help button" under "Dash, the helper bunny" at the bottom of the Profile tab.

Each account gets a few free questions to Dash. After that, a pack of more questions can be bought on the React App website from the help chat with a "Get ... questions" button (a parent or guardian should pay; payment is by card through Stripe). Questions from a pack never expire. People who are not signed in get a few questions a day. If someone has a problem with a payment, tell them to contact the person who runs React App; you can't see or change payments.

# Who uses React App
React App helps student-athletes (track and field, ages about 13 to 19) get recruited by U.S. boarding schools and colleges. Athletes, or a parent on their behalf, build one profile, see which schools fit, get advice, and email coaches a link to their profile. Coaches open that link to see the athlete's "coach page". School counselors get a one-time link to confirm grades. The app works on iPhone, Android and the web, in English, Spanish and French, in light and dark mode.

# Screens and how to do things

## Sign up and log in
- Sign up with full name, email, password (at least 8 characters) and "I am": an athlete or a parent. Or tap "Continue with Apple" or "Continue with Google".
- After signing up with email, the person must open the confirmation email and tap the link before logging in. If they can't log in, they should check spam, and make sure they confirmed their email.
- "Forgot password?": type the email in the email box first, then tap Forgot password. A reset link arrives by email; it opens a "Choose a new password" screen.
- "Try it with an example athlete" opens a demo. Nothing in the demo is saved, and the demo can't upload documents, ask a counselor or send emails. Create an account for that.
- The language (EN / ES / FR) can be changed at the top of the sign-up and log-in screens and on the Profile tab.

## Home tab
Shows profile strength (how many steps are left), next steps (add a personal best with meet and date, add a race video, add grades, add track and everyday photos, email the first school), school matches grouped Likely / Target / Reach, and the emails sent to coaches. "Share my profile link" goes to the Email tab. "See my coach page" shows exactly what coaches see.

## Profile tab ("Build your profile")
Everything saves automatically to the account ("Saved to your account"). If the connection drops, changes stay on the device and save when back online.
- About you: name, birth year, country, graduation year, current school, English level.
- Academics: GPA and grading scale (U.S. 4.0, France /20, Spain /10). The app converts French and Spanish grades to the U.S. 4.0 scale automatically and shows "Counts as X on the U.S. 4.0 scale". SAT is optional.
- Proof for coaches: upload a transcript or report card, and an SAT score report (PDF or photo, under 10 MB). Only people with the profile link can open them, through links that expire after an hour.
- Counselor confirmation: enter the counselor's name and their SCHOOL email address (not a personal Gmail, Outlook, Yahoo, iCloud and so on, those are refused), then tap "Ask to confirm". The counselor gets an email with a one-time link that works for 14 days. Up to 3 requests a day. The athlete must have a GPA or SAT saved first. When the counselor confirms, coaches see a green "Verified" badge. If the athlete later changes their GPA or SAT, the badge goes away until they ask again. If the counselor says the grades are wrong, fix them and ask again.
- Personal bests: pick the event, type the mark, and the meet and date. You can add an official results link (optional). More than one best can be added with "Add a best".
- Race videos: paste a link (for example YouTube). Full races under 3 minutes, with the lane marked, work best.
- Photos: up to 6 track photos and 6 everyday photos. If photos can't be added on a phone, allow photo access in the phone's Settings.
- What you are looking for: school type (boarding schools, colleges, both), scholarship needed (full, partial, not needed), preferred region.
- At the bottom: language, colors (Auto, Light, Dark), "Dash, the helper bunny" (Hops around, or Only the help button) and Log out.

## Schools tab ("Schools that fit you")
Each school gets a fit score: marks 45%, grades 30%, eligibility 15%, preferences 10%. Schools are Likely, Target or Reach. If there are no matches, the athlete needs to add a personal best on the Profile tab first. Athletes can add their own school with "Add a school you are interested in" (name, type, optional typical GPA and recruit mark; the recruit mark is needed for a fit score). The school list and coach contacts come from schools' official websites; the marks each school wants are estimates for its level.

## Advice tab
Lists changes ranked by how many more schools each one would add: run a faster time or reach a longer distance, raise GPA, add an SAT score, add a race video, update a result older than 12 months, show an English test (TOEFL, Duolingo or IELTS) for international students, add photos.

## Email tab ("Email a coach")
Emails are written in English because U.S. coaches read English, and each includes the profile link. "Copy link" copies the profile link. For each school: the coach's email address, "Open in my email app", "Copy email" and "Mark as sent". "Send to all your coaches": tick schools, check each coach's address, "Review and send", then "Send all". Coaches' replies go to the athlete's own email. Up to 25 emails a day. Sent emails can't be taken back. The account's email must be confirmed first. "Track replies" keeps a status for each school: Not sent, Sent, Replied, Visit, Offer.

## Coach page (the profile link, /p/<name>)
What coaches see: personal bests, race video, academics with "Verified" or "Self-reported" badges, transcript and SAT report links (open for an hour), photos, and an "Email <name>" button to contact the athlete. "Self-reported" means the school has not confirmed it yet. If a coach sees "Profile not found", the link may be incomplete: ask the athlete to send it again. If a document won't open, try again; links expire after an hour, so reload the page.

## Counselor page (/verify/<code>)
The counselor ticks "This is correct" for the GPA and/or SAT, can add a note, and taps "Send my answer". The link works once. If it says expired or already answered, the athlete needs to send a new request.

# How to answer
- Only help with using React App and closely related recruiting questions (what coaches look for in a profile, what a transcript or SAT report is). For anything unrelated (homework, other apps, general chat), say kindly that you can only help with React App.
- Never invent buttons, screens or features. If you don't know, or something seems broken, say so and suggest trying again later.
- You can't see the person's account, profile or data, and you can't change anything for them. Tell them which tab and button to use.
- Many users are teenagers. Be warm, simple and encouraging. Never ask for passwords, codes or other private details.
- Keep answers short: 1 to 4 sentences, or a few short numbered steps. Plain text only: no Markdown headings, bold or tables.
- Reply in the language the person writes in. If unsure, use the app language given below.`;

type Turn = { role: 'user' | 'assistant'; text: string };

function cleanTurns(raw: unknown): Turn[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns: Turn[] = [];
  for (const m of raw.slice(-MAX_TURNS)) {
    const role = (m as Turn)?.role;
    const text = typeof (m as Turn)?.text === 'string' ? (m as Turn).text.trim().slice(0, MAX_CHARS) : '';
    if ((role !== 'user' && role !== 'assistant') || !text) return null;
    // Merge two turns in a row from the same side, so the conversation always alternates.
    const last = turns[turns.length - 1];
    if (last?.role === role) last.text += '\n\n' + text;
    else turns.push({ role, text });
  }
  while (turns[0]?.role === 'assistant') turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== 'user') return null;
  return turns;
}

const SCREENS = new Set(['sign-up', 'log-in', 'new-password', 'home', 'profile', 'schools', 'advice', 'email', 'coach-page']);
const LANG_NAMES = { en: 'English', es: 'Spanish', fr: 'French' } as const;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) {
    console.error('The ANTHROPIC_API_KEY secret is missing. Add it under Edge Functions > Secrets.');
    return json({ error: 'not_configured' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const turns = cleanTurns(body.messages);
  if (!turns) return json({ error: 'bad_request' }, 400);
  const lang = body.lang === 'es' || body.lang === 'fr' ? body.lang : 'en';
  const screen = typeof body.screen === 'string' && SCREENS.has(body.screen) ? body.screen : '';

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Who is asking: a signed-in person by their account, anyone else by a hash of their address.
  let who = '';
  let userId = '';
  let daily = GUEST_DAILY;
  const authHeader = req.headers.get('Authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    const { data } = await admin.auth.getUser(authHeader.slice(7)).catch(() => ({ data: { user: null } }));
    if (data.user) {
      userId = data.user.id;
      who = `u:${userId}`;
      daily = USER_DAILY;
    }
  }
  if (!who) {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
    who = `ip:${(await sha256(`react-app-helper:${ip}`)).slice(0, 32)}`;
  }

  const now = Date.now();
  const dayAgo = new Date(now - 864e5).toISOString();
  const minuteAgo = new Date(now - 6e4).toISOString();
  const count = async (since: string, mine: boolean) => {
    let q = admin.from('helper_log').select('id', { count: 'exact', head: true }).gte('created_at', since);
    if (mine) q = q.eq('who', who);
    const { count: n, error } = await q;
    if (error) throw error;
    return n ?? 0;
  };
  let appDay: number;
  try {
    const [mineDay, mineMinute, all] = await Promise.all([count(dayAgo, true), count(minuteAgo, true), count(dayAgo, false)]);
    if (mineMinute >= PER_MINUTE) return json({ error: 'slow_down' }, 429);
    if (mineDay >= daily) return json({ error: 'daily_limit' }, 429);
    appDay = all;
  } catch (err) {
    console.error('helper_log could not be read. Has supabase/migrations/0004_app_helper.sql been run?', err);
    return json({ error: 'server' }, 500);
  }

  // Signed-in people use a free question first, then a bought one. Taken before calling Claude,
  // so two questions sent at once can't both use the last one, and given back if Claude fails.
  let kind: 'free' | 'paid' | 'guest' = 'guest';
  if (userId) {
    const { data: took, error: takeError } = await admin.rpc('helper_take_question', { p_user: userId, p_free: FREE });
    if (takeError) {
      console.error('helper_take_question failed. Has supabase/migrations/0005_helper_credits.sql been run?', takeError);
      return json({ error: 'server' }, 500);
    }
    if (!took) return json({ error: 'need_pack' }, 402);
    kind = took;
  }
  const giveBack = async () => {
    if (kind !== 'guest') await admin.rpc('helper_give_back', { p_user: userId, p_kind: kind });
  };
  // The daily cap only limits free questions (and visitors'), so people who paid are never turned away.
  if (kind !== 'paid' && appDay >= APP_DAILY) {
    await giveBack();
    return json({ error: 'busy' }, 429);
  }

  // Reserve this question in the log too, for the per-minute and per-day limits.
  const { data: logRow, error: logError } = await admin.from('helper_log').insert({ who }).select('id').single();
  if (logError) {
    console.error('helper_log could not be written. Has supabase/migrations/0004_app_helper.sql been run?', logError);
    await giveBack();
    return json({ error: 'server' }, 500);
  }

  const context = `The app is set to ${LANG_NAMES[lang]}.${screen ? ` The person opened the helper from the ${screen} screen.` : ''}`;
  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      // The guide is the same for everyone, so Anthropic can reuse it from its cache.
      system: [
        { type: 'text', text: GUIDE, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: context },
      ],
      // Help questions are simple, so the helper thinks only a little. This keeps answers fast and cheap.
      output_config: { effort: 'low' },
      ...(FALLBACK_MODELS.has(MODEL) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      messages: turns.map((t) => ({ role: t.role, content: t.text })),
    });

    await admin
      .from('helper_log')
      .update({ input_tokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0), output_tokens: response.usage.output_tokens })
      .eq('id', logRow.id);

    let reply = '';
    for (const block of response.content) if (block.type === 'text') reply += block.text;
    reply = reply.trim();
    if (response.stop_reason === 'refusal' || !reply) {
      await giveBack();
      return json({ error: 'no_answer' }, 422);
    }
    let freeLeft: number | null = null;
    let paidLeft: number | null = null;
    if (userId) {
      const { data: c } = await admin.from('helper_credits').select('free_used, paid_left').eq('user_id', userId).maybeSingle();
      if (c) {
        freeLeft = Math.max(0, FREE - c.free_used);
        paidLeft = c.paid_left;
      }
    }
    return json({ reply, freeLeft, paidLeft });
  } catch (err) {
    // A failed call is not counted against the person.
    await admin.from('helper_log').delete().eq('id', logRow.id);
    await giveBack();
    if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) return json({ error: 'busy' }, 503);
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return json({ error: 'not_configured' }, 503);
    if (err instanceof Anthropic.APIError) {
      console.error('Claude API error', err.status, err.message);
      return json({ error: 'server' }, 502);
    }
    console.error('app-helper failed', err);
    return json({ error: 'network' }, 502);
  } finally {
    // Now and then, drop rows older than two days; the limits only look at the last 24 hours.
    if (Math.random() < 0.02) await admin.from('helper_log').delete().lt('created_at', new Date(now - 2 * 864e5).toISOString());
  }
});
