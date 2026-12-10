import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import { Button, Card, Choice, Field, Row, Text } from '@/components/ui';
import { LANGS, translate, type Lang, type StringKey } from '@/lib/i18n';
import { Fonts, Radius, Space, useTheme } from '@/lib/theme';
import { answerVerification, loadCounselorView, type CounselorView } from '@/lib/verify';
import { Tap } from '@/components/tap';

type Phase = 'loading' | 'form' | 'sending' | 'confirmed' | 'rejected' | 'answered' | 'expired' | 'not_found' | 'error';

const SCALE_KEY = { us: 'scale_us', fr: 'scale_fr', es: 'scale_es' } as const;

/**
 * The page a school counselor opens from the email an athlete asked us to send.
 * The counselor ticks what is correct; only ticked values show as Verified to coaches.
 */
export default function VerifyPage() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { c } = useTheme();
  const [lang, setLang] = useState<Lang>('en');
  const [phase, setPhase] = useState<Phase>('loading');
  const [view, setView] = useState<CounselorView | null>(null);
  const [gpaOk, setGpaOk] = useState(false);
  const [satOk, setSatOk] = useState(false);
  const [note, setNote] = useState('');
  const t = (key: StringKey, vars?: Record<string, string | number>) => translate(lang, key, vars);

  useEffect(() => {
    if (!token) return;
    loadCounselorView(token).then((r) => {
      if ('error' in r) return setPhase(r.error === 'not_found' ? 'not_found' : 'error');
      setView(r.data);
      if (LANGS.includes(r.data.lang)) setLang(r.data.lang);
      setPhase(r.data.state === 'open' ? 'form' : r.data.state);
    });
  }, [token]);

  async function send() {
    if (!token) return;
    setPhase('sending');
    const r = await answerVerification(token, { gpaOk, satOk, note: note.trim() });
    if ('error' in r) return setPhase(r.error === 'answered' ? 'answered' : r.error === 'expired' ? 'expired' : 'error');
    setPhase(r.data.status);
  }

  const message: Partial<Record<Phase, StringKey>> = {
    loading: 'loading',
    confirmed: 'vp_done_ok',
    rejected: 'vp_done_no',
    answered: 'vp_answered',
    expired: 'vp_expired',
    not_found: 'vp_not_found',
    error: 'net_error',
  };

  const check = (on: boolean, set: (v: boolean) => void, label: string, value: string) => (
    <Tap
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => set(!on)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: on ? c.good : c.line, backgroundColor: on ? c.goodSoft : c.surface, borderRadius: Radius.md, padding: 14 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? c.good : c.muted, backgroundColor: on ? c.good : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on && <Text color="#ffffff" style={{ fontFamily: Fonts.bold, fontSize: 14, lineHeight: 16 }}>✓</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text kind="label">{label}</Text>
        <Text kind="bold" style={{ fontSize: 17 }}>{value}</Text>
      </View>
      <Text kind="small" color={on ? c.good : c.muted}>{t('vp_correct')}</Text>
    </Tap>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 620, alignSelf: 'center', padding: 20, gap: Space.lg }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Logo />
          <Choice value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: l.toUpperCase() }))} />
        </Row>

        {phase === 'form' || phase === 'sending' ? (
          view && (
            <>
              <View style={{ gap: 6 }}>
                <Text kind="display">{t('vp_title', { name: view.athlete })}</Text>
                <Text muted>{t('vp_lead', { name: view.athlete })}</Text>
                {view.school ? <Text kind="small" muted>{view.school}</Text> : null}
              </View>
              <Card>
                {view.gpa ? check(gpaOk, setGpaOk, t('f_gpa'), `${view.gpa} · ${t(SCALE_KEY[view.scale] ?? 'scale_us')}`) : null}
                {view.sat ? check(satOk, setSatOk, t('c_sat'), view.sat) : null}
                {(view.proofs.transcript || view.proofs.sat) && (
                  <View style={{ gap: 8 }}>
                    <Text kind="label">{t('vp_docs')}</Text>
                    <Row gap={8}>
                      {view.proofs.transcript && <Button small kind="outline" title={t('c_view_transcript')} onPress={() => Linking.openURL(view.proofs.transcript!)} />}
                      {view.proofs.sat && <Button small kind="outline" title={t('c_view_sat')} onPress={() => Linking.openURL(view.proofs.sat!)} />}
                    </Row>
                  </View>
                )}
                <Field label={t('vp_note')} hint={t('vp_note_hint')} value={note} onChangeText={setNote} multiline maxLength={1000} />
                <Button title={phase === 'sending' ? t('counselor_sending') : t('vp_send')} disabled={phase === 'sending'} onPress={send} />
                <Text kind="small" muted>{t('vp_footer')}</Text>
              </Card>
            </>
          )
        ) : (
          <Card>
            <Text color={phase === 'confirmed' ? c.good : c.ink}>{t(message[phase] ?? 'net_error')}</Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
