import { FunctionsHttpError } from '@supabase/supabase-js';

import { VERIFY_FUNCTION } from './config';
import type { Lang } from './i18n';
import type { Profile } from './store';
import { supabase } from './supabase';

export type ProofKind = 'transcript' | 'sat';
export const PROOF_KINDS: ProofKind[] = ['transcript', 'sat'];
export const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;

/** One request to a counselor, as the athlete sees it. */
export type Verification = {
  id: string;
  counselor_name: string;
  counselor_email: string;
  gpa: string;
  scale: Profile['scale'];
  sat: string;
  status: 'pending' | 'confirmed' | 'rejected';
  gpa_ok: boolean | null;
  sat_ok: boolean | null;
  note: string | null;
  created_at: string;
  answered_at: string | null;
};

/** The counselor confirmation a coach sees. Values are only there for what the counselor confirmed. */
export type PublicVerification = {
  counselor: string;
  domain: string;
  school: string;
  gpa: string | null;
  scale: Profile['scale'];
  sat: string | null;
  at: string;
};

export type ProofFlags = { transcript: boolean; sat: boolean };

/**
 * What a coach can trust: a value counts as verified only while it still matches
 * what the counselor confirmed. Change the GPA and the badge goes away until it is confirmed again.
 */
export function trustOf(
  p: Pick<Profile, 'gpa' | 'scale' | 'sat'>,
  v: Pick<PublicVerification, 'gpa' | 'scale' | 'sat'> | null | undefined,
) {
  const same = (a: string | null | undefined, b: string) => !!a && Number(a) > 0 && Number(a) === Number(b);
  return {
    gpa: !!v && v.scale === p.scale && same(v.gpa, p.gpa),
    sat: !!v && same(v.sat, p.sat),
  };
}

/** Uploads (or replaces) the athlete's transcript or SAT score report in their private folder. */
export async function uploadProof(userId: string, kind: ProofKind, uri: string, mimeType?: string) {
  const res = await fetch(uri);
  const body = await res.arrayBuffer();
  const type = mimeType || res.headers.get('content-type') || 'application/pdf';
  const { error } = await supabase.storage.from('proofs').upload(`${userId}/${kind}`, body, { contentType: type, upsert: true });
  if (error) throw error;
}

export async function removeProof(userId: string, kind: ProofKind) {
  const { error } = await supabase.storage.from('proofs').remove([`${userId}/${kind}`]);
  if (error) throw error;
}

/** Which proofs the athlete has uploaded, read from storage rather than from the profile. */
export async function myProofs(userId: string): Promise<ProofFlags> {
  const { data } = await supabase.storage.from('proofs').list(userId);
  return { transcript: !!data?.some((f) => f.name === 'transcript'), sat: !!data?.some((f) => f.name === 'sat') };
}

/** A short-lived link the athlete can use to check their own upload. */
export async function myProofLink(userId: string, kind: ProofKind) {
  const { data } = await supabase.storage.from('proofs').createSignedUrl(`${userId}/${kind}`, 300);
  return data?.signedUrl ?? null;
}

export async function myLatestVerification(userId: string): Promise<Verification | null> {
  const { data } = await supabase
    .from('verifications')
    .select('id, counselor_name, counselor_email, gpa, scale, sat, status, gpa_ok, sat_ok, note, created_at, answered_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as Verification | null) ?? null;
}

async function call<T>(body: Record<string, unknown>): Promise<{ data: T } | { error: string }> {
  const { data, error } = await supabase.functions.invoke(VERIFY_FUNCTION, { body });
  if (!error) return { data: data as T };
  if (error instanceof FunctionsHttpError) {
    const out = await error.context.json().catch(() => ({}));
    if (typeof out?.error === 'string') return { error: out.error };
  }
  return { error: 'network' };
}

export type RequestError = 'school_email' | 'daily_limit' | 'nothing_to_verify' | 'not_signed_in' | 'not_configured' | 'send_failed' | 'network';

/** Emails the counselor a one-time link. The server copies the GPA and SAT from the saved profile. */
export async function requestVerification(
  counselorName: string,
  counselorEmail: string,
  lang: Lang,
): Promise<{ verification: Verification } | { error: RequestError }> {
  const r = await call<{ verification: Verification }>({ action: 'request', counselorName, counselorEmail, lang });
  return 'data' in r ? { verification: r.data.verification } : { error: r.error as RequestError };
}

export type CounselorView = {
  state: 'open' | 'answered' | 'expired';
  lang: Lang;
  counselor: string;
  athlete: string;
  school: string;
  gpa: string;
  scale: Profile['scale'];
  sat: string;
  proofs: Partial<Record<ProofKind, string>>;
};

export async function loadCounselorView(token: string) {
  return call<CounselorView>({ action: 'view', token });
}

export async function answerVerification(token: string, answer: { gpaOk: boolean; satOk: boolean; note: string }) {
  return call<{ status: 'confirmed' | 'rejected' }>({ action: 'answer', token, ...answer });
}

/** Links a coach can open to see the athlete's transcript and SAT report. They expire after an hour. */
export async function publicProofLinks(slug: string) {
  return call<{ proofs: Partial<Record<ProofKind, string>>; expiresIn: number }>({ action: 'proofs', slug });
}
