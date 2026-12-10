import * as DocumentPicker from 'expo-document-picker';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Divider, Field, FieldRow, Row, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { isEmail } from '@/lib/send';
import { useStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import {
  MAX_PROOF_BYTES,
  PROOF_KINDS,
  PROOF_TYPES,
  myLatestVerification,
  myProofLink,
  myProofs,
  removeProof,
  requestVerification,
  trustOf,
  uploadProof,
  type ProofFlags,
  type ProofKind,
  type RequestError,
  type Verification,
} from '@/lib/verify';

const ERRORS: Record<RequestError, Parameters<ReturnType<typeof useT>['t']>[0]> = {
  school_email: 'v_err_school_email',
  daily_limit: 'v_err_daily_limit',
  nothing_to_verify: 'v_err_nothing',
  not_signed_in: 'confirm_email_send',
  not_configured: 'v_err_send',
  send_failed: 'v_err_send',
  network: 'net_error',
};

/**
 * Lets the athlete back up their GPA and SAT: upload a transcript and SAT score report,
 * and ask their school counselor to confirm the numbers. Shown inside the Academics section.
 */
export function Proofs() {
  const { state, sync } = useStore();
  const { t, lang } = useT();
  const { c } = useTheme();
  const userId = !state.demo ? state.userId : null;
  const [have, setHave] = useState<ProofFlags>({ transcript: false, sat: false });
  const [busy, setBusy] = useState<ProofKind | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [v, setV] = useState<Verification | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    myProofs(userId).then(setHave).catch(() => {});
    myLatestVerification(userId)
      .then((x) => {
        setV(x);
        if (x) {
          setName(x.counselor_name);
          setEmail(x.counselor_email);
        }
      })
      .catch(() => {});
  }, [userId]);

  if (!userId) return <Text kind="small" muted>{t('v_demo')}</Text>;

  async function pick(kind: ProofKind) {
    if (!userId) return;
    setFileError(null);
    const res = await DocumentPicker.getDocumentAsync({ type: PROOF_TYPES, copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    if (a.size && a.size > MAX_PROOF_BYTES) return setFileError(t('proof_too_big'));
    setBusy(kind);
    try {
      await uploadProof(userId, kind, a.uri, a.mimeType);
      setHave((h) => ({ ...h, [kind]: true }));
    } catch {
      setFileError(t('net_error'));
    }
    setBusy(null);
  }

  async function remove(kind: ProofKind) {
    if (!userId) return;
    setBusy(kind);
    try {
      await removeProof(userId, kind);
      setHave((h) => ({ ...h, [kind]: false }));
    } catch {
      setFileError(t('net_error'));
    }
    setBusy(null);
  }

  async function view(kind: ProofKind) {
    if (!userId) return;
    const url = await myProofLink(userId, kind);
    if (url) Linking.openURL(url);
    else setFileError(t('net_error'));
  }

  async function ask() {
    setSendError(null);
    if (!name.trim()) return setSendError(t('need_name'));
    if (!isEmail(email)) return setSendError(t('need_email'));
    setSending(true);
    const r = await requestVerification(name.trim(), email.trim(), lang);
    setSending(false);
    if ('error' in r) return setSendError(t(ERRORS[r.error] ?? 'net_error'));
    setV(r.verification);
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
  const trust =
    v?.status === 'confirmed'
      ? trustOf(state.profile, { scale: v.scale, gpa: v.gpa_ok ? v.gpa : null, sat: v.sat_ok ? v.sat : null })
      : null;
  const stillMatches = !!trust && (trust.gpa || trust.sat);

  return (
    <View style={{ gap: 12 }}>
      <Divider />
      <Text kind="bold">{t('h_proof')}</Text>
      <Text kind="small" muted>{t('proof_lead')}</Text>

      {PROOF_KINDS.map((kind) => (
        <Row key={kind} style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ gap: 3, flexShrink: 1 }}>
            <Text>{t(kind === 'transcript' ? 'proof_transcript' : 'proof_sat')}</Text>
            <Badge tone={have[kind] ? 'good' : 'muted'}>{t(have[kind] ? 'proof_done' : 'proof_none')}</Badge>
          </View>
          <Row gap={6}>
            {have[kind] && <Button small kind="ghost" title={t('proof_view')} onPress={() => view(kind)} />}
            {have[kind] && <Button small kind="ghost" title={t('remove')} disabled={busy === kind} onPress={() => remove(kind)} />}
            <Button
              small
              kind="outline"
              disabled={busy === kind}
              title={busy === kind ? t('uploading') : t(have[kind] ? 'proof_replace' : 'proof_upload')}
              onPress={() => pick(kind)}
            />
          </Row>
        </Row>
      ))}
      {fileError && <Text kind="small" color={c.warn}>{fileError}</Text>}
      <Text kind="small" muted>{t('proof_private')}</Text>

      <Text kind="bold" style={{ marginTop: 6 }}>{t('counselor_title')}</Text>
      {v && (
        <View style={{ gap: 4 }}>
          {v.status === 'pending' && <Text kind="small" color={c.accent}>{t('v_pending', { name: v.counselor_name, d: date(v.created_at) })}</Text>}
          {v.status === 'confirmed' && stillMatches && (
            <Text kind="small" color={c.good}>{t('v_confirmed', { name: v.counselor_name, d: date(v.answered_at ?? v.created_at) })}</Text>
          )}
          {v.status === 'confirmed' && !stillMatches && <Text kind="small" color={c.warn}>{t('v_changed', { name: v.counselor_name })}</Text>}
          {v.status === 'rejected' && <Text kind="small" color={c.warn}>{t('v_rejected', { name: v.counselor_name })}</Text>}
          {v.note && v.status !== 'pending' && <Text kind="small" muted>{t('v_note', { note: v.note })}</Text>}
        </View>
      )}
      <FieldRow>
        <Field label={t('f_counselor_name')} value={name} onChangeText={setName} autoComplete="off" />
        <Field
          label={t('f_counselor_email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="off"
          hint={t('counselor_hint')}
        />
      </FieldRow>
      {sendError && <Text kind="small" color={c.warn}>{sendError}</Text>}
      <Button
        small
        title={sending ? t('counselor_sending') : t('counselor_send')}
        style={{ alignSelf: 'flex-start' }}
        // Wait for the latest grades to save, because the server sends the counselor what is saved.
        disabled={sending || sync === 'saving'}
        onPress={ask}
      />
    </View>
  );
}
