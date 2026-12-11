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

## If the helper doesn't answer

Open Supabase > Edge Functions > `app-helper` > **Logs** (or **Invocations**) and ask the helper a question.

| What you see | What to fix |
| --- | --- |
| No `app-helper` function in the list | Do step 4. |
| The call shows status 401 | Turn **Verify JWT OFF** in the function's Details (step 4). |
| The helper says it isn't switched on yet, or the log says the key is missing | Add `ANTHROPIC_API_KEY` (step 3), then deploy the function again. |
| The log mentions `helper_log` | Run the SQL from step 2. |
| The log shows a 401 or "invalid x-api-key" from Anthropic | The key was copied wrong or deleted. Make a new one and update the secret. |
| The log mentions credit or billing | Add credit in platform.claude.com > Billing. |

## 5. Turn on paid question packs (Stripe)

Each account gets 6 free questions in total. After that, the help chat offers a pack of 50 questions for
$6, paid by card through Stripe on the website. On the iPhone and Android apps it only says more questions
are available on the website, because Apple and Google have their own rules for selling things inside apps.

Stripe accounts are for adults (18+), so a parent sets this up too.

1. Create an account at https://dashboard.stripe.com and fill in the business details Stripe asks for, so it
   can pay money out to the parent's bank account. Stripe keeps about 2.9% + 30¢ of each $6 payment.
2. Run `supabase/migrations/0005_helper_credits.sql` in Supabase > SQL Editor (after `0004`).
3. Deploy two more functions the same way as step 4, each with **Verify JWT OFF**:
   `helper-checkout` from `supabase/functions/helper-checkout/index.ts`, and
   `stripe-webhook` from `supabase/functions/stripe-webhook/index.ts`.
4. In Stripe > Developers > API keys, copy the **Secret key** (starts with `sk_`) into a Supabase secret
   named `STRIPE_SECRET_KEY`.
5. In Stripe > Developers > Webhooks, click **Add endpoint**. The URL is
   `https://wvsedwlezvvwtogugmtn.supabase.co/functions/v1/stripe-webhook`. Pick the events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Save it, copy its
   **Signing secret** (starts with `whsec_`) into a Supabase secret named `STRIPE_WEBHOOK_SECRET`.

Try it first with Stripe's **Test mode** keys and the test card 4242 4242 4242 4242 (any future date, any
CVC). Then switch both keys to the live ones.

Optional secrets to change the deal without touching code: `HELPER_FREE` (free questions, default 6),
`HELPER_PACK_QUESTIONS` (default 50) and `HELPER_PACK_CENTS` (default 600, which is $6).

To see who bought what, open Supabase > Table Editor > `helper_purchases`. To refund someone, refund the
payment in Stripe and lower their `paid_left` in `helper_credits`.

## Dash, the helper bunny

On the athlete's own tabs, Dash runs and hops back and forth along the bottom of the screen, stopping short of
the help button. While he roams, taps go straight through him, so he never blocks a button. When nobody has
tapped or typed for 20 seconds, he stops and asks if they need a hand: "Ask me" opens the chat, and "Not now",
the close button or 12 seconds without an answer sends him back to hopping. He then waits 4 minutes before
asking again (10 after "Not now"). Between runs he sometimes does a little antic: eats a carrot, naps with floating Zzz, squeaks in a speech bubble, looks around, does a flip, dances, stretches or sends hearts. The first time an account signs in on a device, a glowing light floats on the screen with "Tap the light!"; tapping it bursts it and Dash pops out to say hello. In development, `__dashDo('eat')` in the browser console makes him do an antic. He hides while the keyboard is up or the chat is open, never shows to
coaches or on the sign-in screens, stays put when "Reduce motion" is on, and athletes can switch him off on
the Profile tab. The help button always stays. His pixel art is in `src/components/dash.tsx`, his moves in
`src/components/dash-buddy.tsx`.

## Limits

- Signed-in athletes and parents: 6 free questions in total, then questions from packs they buy. Never more than 60 a day.
- Anyone not signed in (coaches, the log-in screen): 3 a day per internet address.
- Everyone: at most 5 questions a minute.
- The whole app: `HELPER_DAILY_CAP` questions a day (default 200), counting all questions. Once it's reached, free and visitor questions get "busy" until the next day; people using a bought pack can still ask.
- If Claude can't answer, the question is given back.

## Cost

Each question costs about 2 to 3 US cents with the default model, Claude Opus 5.5. Claude is billed by
"tokens" (pieces of words): $4 per million read and $20 per million written. One question reads about
4,000 (the app guide plus the chat so far) and writes a few hundred.

- Each account's 6 free questions cost you about 15¢ in total.
- A $6 pack of 50 questions costs about $1.25 in Claude use and about 47¢ in Stripe fees, so about $4.25 is left.
- The daily cap of 200 keeps free questions to at most about $5 a day.

To make it about 20 times cheaper, add the secret `HELPER_MODEL` with the value `claude-haiku-5-5`.
Answers are a little less careful but fine for simple "where is the button" questions.
You can see exactly what was spent in platform.claude.com > Usage.

## Keeping it accurate

The helper only knows what is written in the `GUIDE` text at the top of
`supabase/functions/app-helper/index.ts`. When a screen or button changes, update that text and deploy
the function again.
