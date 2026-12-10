# Turning on the in-app helper

The help button (bottom right of every screen) opens a small AI chat with Dash, the 8-bit helper bunny, that answers questions about using
React App. It runs on Claude, made by Anthropic. The app code is ready; these one-time steps switch it on.

## 1. Get a Claude API key (a parent sets this up)

Anthropic's developer accounts are for adults (18+), and they need a payment card, so ask a parent or
guardian to do this part.

1. Go to https://platform.claude.com and create an account.
2. Under **Billing**, add a card and buy a small amount of credit, for example $5 or $10. The helper stops
   working when the credit runs out, so nothing is charged by surprise. You can also set a monthly spend limit.
3. Under **API keys**, create a key named "React App helper" and copy it. It starts with `sk-ant-`.
   Treat it like a password: never paste it into the app code, a chat, or GitHub.

## 2. Create the log table

In Supabase > SQL Editor, paste all of `supabase/migrations/0004_app_helper.sql` and press Run.
It records who asked and when (never the question), so each person's daily limit works.

## 3. Add the key to Supabase

Supabase > Edge Functions > Secrets > Add new secret:

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | the key from step 1 |
| `HELPER_DAILY_CAP` | optional, most questions for the whole app per day (default 200) |
| `HELPER_MODEL` | optional, see "Cost" below (default `claude-opus-5-5`) |

## 4. Deploy the function

Supabase > Edge Functions > Deploy a new function > Via Editor. Name it `app-helper`, paste all of
`supabase/functions/app-helper/index.ts`, and deploy. Then open its **Details** and turn **Verify JWT
OFF**, because coaches and people on the log-in screen aren't signed in. The function checks who is
signed in itself.

If Supabase gives the function a different address than `app-helper`, put that address in
`HELPER_FUNCTION` in `src/lib/config.ts`.

## Dash, the helper bunny

Once a day, when an athlete sits on one of their tabs for 20 seconds without tapping or typing, Dash hops in above
the help button and asks if they need a hand. "Ask me" opens the chat; "Not now", the close button, or 12 seconds
without an answer sends him away. He never shows to coaches or on the sign-in screens, and athletes can switch
him off on the Profile tab. The help button always stays. His pixel art is in `src/components/dash.tsx`.

## Limits

- Signed-in athletes and parents: 30 questions a day.
- Anyone not signed in (coaches, the log-in screen): 10 a day per internet address.
- Everyone: at most 5 questions a minute.
- The whole app: `HELPER_DAILY_CAP` questions a day (default 200). After that, the helper says it is busy until the next day.

## Cost

Each question costs about 2 to 3 US cents with the default model, Claude Opus 5.5. Claude is billed by
"tokens" (pieces of words): $4 per million read and $20 per million written. One question reads about
4,000 (the app guide plus the chat so far) and writes a few hundred.

- 20 questions a day is about $0.50 a day, or $15 a month.
- The daily cap of 200 means the most it can cost is about $5 to $6 a day.

To make it about 20 times cheaper, add the secret `HELPER_MODEL` with the value `claude-haiku-5-5`.
Answers are a little less careful but fine for simple "where is the button" questions.
You can see exactly what was spent in platform.claude.com > Usage.

## Keeping it accurate

The helper only knows what is written in the `GUIDE` text at the top of
`supabase/functions/app-helper/index.ts`. When a screen or button changes, update that text and deploy
the function again.
