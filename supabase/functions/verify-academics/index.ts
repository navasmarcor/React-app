// Lets coaches trust an athlete's grades and SAT score.
//
// Actions (POST JSON with an "action" field):
//   request  (signed-in athlete)  emails the athlete's school counselor a one-time link to confirm
//                                 the GPA and SAT saved on the athlete's profile.
//   view     (counselor, token)   what the counselor is asked to confirm, with the proof documents.
//   answer   (counselor, token)   the counselor's answer.
//   proofs   (anyone, slug)       short-lived links to a public profile's transcript and SAT report.
//
// Deploy with "Verify JWT" turned OFF (Supabase > Edge Functions > verify-academics > Details),
// because counselors and coaches are not signed in. The "request" action checks the athlete itself.
//
// Secrets: the same RESEND_API_KEY and EMAIL_FROM as send-coach-emails. Optional SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

/** Most counselor requests one athlete can send in 24 hours. */
const DAILY_LIMIT = 3;
/** How long a coach's or counselor's document link works. */
const LINK_SECONDS = 60 * 60;
const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://navasmarcor.github.io/React-app').replace(/\/$/, '');

/**
 * Personal email providers. A counselor confirmation must come from a school address,
 * so coaches can see which school vouched for the athlete.
 */
const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.es', 'yahoo.fr', 'ymail.com', 'hotmail.com', 'hotmail.es',
  'hotmail.fr', 'outlook.com', 'outlook.es', 'outlook.fr', 'live.com', 'live.fr', 'msn.com', 'icloud.com', 'me.com',
  'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'gmx.fr', 'yandex.com', 'yandex.ru',
  'mail.ru', 'mail.com', 'qq.com', '163.com', '126.com', 'orange.fr', 'free.fr', 'laposte.net', 'sfr.fr', 'wanadoo.fr',
  'telefonica.net', 'terra.es', 'web.de', 'zoho.com', 'tutanota.com', 'hey.com', 'fastmail.com',
]);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const isEmail = (s: unknown): s is string => typeof s === 'string' && s.length <= 254 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

type Lang = 'en' | 'es' | 'fr';
const SCALES: Record<Lang, Record<string, string>> = {
  en: { us: 'U.S. 4.0 scale', fr: 'French 0-20 scale', es: 'Spanish 0-10 scale' },
  es: { us: 'escala de EE. UU. sobre 4,0', fr: 'escala francesa sobre 20', es: 'escala española sobre 10' },
  fr: { us: 'échelle américaine sur 4,0', fr: 'échelle française sur 20', es: 'échelle espagnole sur 10' },
};

function counselorEmail(lang: Lang, v: { counselor: string; athlete: string; school: string; gpa: string; scale: string; sat: string; url: string }) {
  const scale = SCALES[lang][v.scale] ?? v.scale;
  const lines = {
    en: {
      subject: `${v.athlete} asks you to confirm their grades`,
      body: [
        `Dear ${v.counselor},`,
        '',
        `${v.athlete}${v.school ? `, a student at ${v.school},` : ''} is applying to schools and college athletics programs through React App. Coaches will see the grades below, and ${v.athlete} has asked you, as their school counselor, to confirm they are correct.`,
        '',
        v.gpa ? `- GPA: ${v.gpa} (${scale})` : '',
        v.sat ? `- SAT: ${v.sat}` : '',
        '',
        `Please open this link to confirm or correct them. It takes under a minute and works once:`,
        v.url,
        '',
        `Coaches will see your name and your school's email domain next to the confirmation. If you do not know this student, you can ignore this email.`,
      ],
    },
    es: {
      subject: `${v.athlete} te pide que confirmes sus notas`,
      body: [
        `Estimado/a ${v.counselor}:`,
        '',
        `${v.athlete}${v.school ? `, alumno/a de ${v.school},` : ''} está solicitando plaza en colegios y programas deportivos universitarios a través de React App. Los entrenadores verán las notas de abajo y ${v.athlete} te pide, como orientador/a de su centro, que confirmes que son correctas.`,
        '',
        v.gpa ? `- Nota media: ${v.gpa} (${scale})` : '',
        v.sat ? `- SAT: ${v.sat}` : '',
        '',
        `Abre este enlace para confirmarlas o corregirlas. Tarda menos de un minuto y solo funciona una vez:`,
        v.url,
        '',
        `Los entrenadores verán tu nombre y el dominio de correo de tu centro junto a la confirmación. Si no conoces a este alumno/a, ignora este correo.`,
      ],
    },
    fr: {
      subject: `${v.athlete} vous demande de confirmer ses notes`,
      body: [
        `Bonjour ${v.counselor},`,
        '',
        `${v.athlete}${v.school ? `, élève à ${v.school},` : ''} postule dans des écoles et des programmes sportifs universitaires via React App. Les entraîneurs verront les notes ci-dessous, et ${v.athlete} vous demande, en tant que conseiller·ère de son établissement, de confirmer qu'elles sont exactes.`,
        '',
        v.gpa ? `- Moyenne : ${v.gpa} (${scale})` : '',
        v.sat ? `- SAT : ${v.sat}` : '',
        '',
        `Ouvrez ce lien pour les confirmer ou les corriger. Cela prend moins d'une minute et ne fonctionne qu'une fois :`,
        v.url,
        '',
        `Les entraîneurs verront votre nom et le domaine e-mail de votre établissement à côté de la confirmation. Si vous ne connaissez pas cet élève, ignorez cet e-mail.`,
      ],
    },
  }[lang];
  return { subject: lines.subject, text: lines.body.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n') };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  /** Signed links to whichever proofs exist in this athlete's folder. */
  async function proofLinks(userId: string) {
    const { data: files } = await admin.storage.from('proofs').list(userId);
    const out: { transcript?: string; sat?: string } = {};
    for (const kind of ['transcript', 'sat'] as const) {
      if (!files?.some((f) => f.name === kind)) continue;
      const { data } = await admin.storage.from('proofs').createSignedUrl(`${userId}/${kind}`, LINK_SECONDS);
      if (data?.signedUrl) out[kind] = data.signedUrl;
    }
    return out;
  }

  async function findByToken(token: unknown) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const { data } = await admin.from('verifications').select('*').eq('token_hash', await sha256(token)).maybeSingle();
    return data;
  }

  switch (body.action) {
    case 'request': {
      const resendKey = Deno.env.get('RESEND_API_KEY');
      const from = Deno.env.get('EMAIL_FROM');
      if (!resendKey || !from) return json({ error: 'not_configured' }, 503);

      const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      });
      const { data: auth } = await asUser.auth.getUser();
      const user = auth.user;
      if (!user?.email || !user.email_confirmed_at) return json({ error: 'not_signed_in' }, 401);

      const counselor = str(body.counselorName, 120);
      const email = str(body.counselorEmail, 254).toLowerCase();
      const lang: Lang = body.lang === 'es' || body.lang === 'fr' ? body.lang : 'en';
      if (!counselor || !isEmail(email)) return json({ error: 'bad_request' }, 400);
      const domain = email.split('@')[1];
      if (FREE_MAIL.has(domain)) return json({ error: 'school_email' }, 400);
      if (email === user.email.toLowerCase()) return json({ error: 'school_email' }, 400);

      const dayAgo = new Date(Date.now() - 864e5).toISOString();
      const { count } = await admin
        .from('verifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .gte('created_at', dayAgo);
      if ((count ?? 0) >= DAILY_LIMIT) return json({ error: 'daily_limit' }, 429);

      // Use what is saved online, never numbers sent with this request.
      const { data: profile } = await admin.from('profiles').select('data').eq('id', user.id).maybeSingle();
      const p = (profile?.data ?? {}) as Record<string, unknown>;
      const snap = {
        athlete_name: str(p.name, 120),
        school: str(p.school, 160),
        gpa: Number(p.gpa) > 0 ? str(p.gpa, 10) : '',
        scale: ['us', 'fr', 'es'].includes(String(p.scale)) ? String(p.scale) : 'us',
        sat: Number(p.sat) > 0 ? str(p.sat, 4) : '',
      };
      if (!snap.athlete_name || (!snap.gpa && !snap.sat)) return json({ error: 'nothing_to_verify' }, 400);

      const token = newToken();
      const { data: row, error } = await admin
        .from('verifications')
        .insert({ user_id: user.id, token_hash: await sha256(token), counselor_name: counselor, counselor_email: email, lang, ...snap })
        .select('id, counselor_name, counselor_email, gpa, scale, sat, status, gpa_ok, sat_ok, note, created_at, answered_at')
        .single();
      if (error) return json({ error: 'server' }, 500);

      const msg = counselorEmail(lang, {
        counselor,
        athlete: snap.athlete_name,
        school: snap.school,
        gpa: snap.gpa,
        scale: snap.scale,
        sat: snap.sat,
        url: `${SITE_URL}/verify/${token}`,
      });
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], reply_to: user.email, subject: msg.subject, text: msg.text }),
      });
      if (!res.ok) {
        await admin.from('verifications').delete().eq('id', row.id);
        return json({ error: 'send_failed' }, 502);
      }
      return json({ verification: row });
    }

    case 'view': {
      const v = await findByToken(body.token);
      if (!v) return json({ error: 'not_found' }, 404);
      const state = v.status !== 'pending' ? 'answered' : new Date(v.expires_at) < new Date() ? 'expired' : 'open';
      return json({
        state,
        lang: v.lang,
        counselor: v.counselor_name,
        athlete: v.athlete_name,
        school: v.school,
        gpa: v.gpa,
        scale: v.scale,
        sat: v.sat,
        proofs: state === 'open' ? await proofLinks(v.user_id) : {},
      });
    }

    case 'answer': {
      const v = await findByToken(body.token);
      if (!v) return json({ error: 'not_found' }, 404);
      if (v.status !== 'pending') return json({ error: 'answered' }, 409);
      if (new Date(v.expires_at) < new Date()) return json({ error: 'expired' }, 410);
      const gpaOk = v.gpa ? body.gpaOk === true : null;
      const satOk = v.sat ? body.satOk === true : null;
      const confirmed = gpaOk === true || satOk === true;
      const { error } = await admin
        .from('verifications')
        .update({
          status: confirmed ? 'confirmed' : 'rejected',
          gpa_ok: gpaOk,
          sat_ok: satOk,
          note: str(body.note, 1000) || null,
          answered_at: new Date().toISOString(),
        })
        .eq('id', v.id)
        .eq('status', 'pending');
      if (error) return json({ error: 'server' }, 500);
      return json({ status: confirmed ? 'confirmed' : 'rejected' });
    }

    case 'proofs': {
      const slug = str(body.slug, 120);
      if (!slug) return json({ error: 'bad_request' }, 400);
      const { data: p } = await admin.from('profiles').select('id').eq('slug', slug).eq('is_public', true).maybeSingle();
      if (!p) return json({ error: 'not_found' }, 404);
      return json({ proofs: await proofLinks(p.id), expiresIn: LINK_SECONDS });
    }

    default:
      return json({ error: 'bad_request' }, 400);
  }
});
