import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIdle, useKeyboardShown } from '@/lib/activity';
import { askHelper, helperScreen, packCost, packPrice, startPackCheckout, type HelperError, type HelperLeft, type HelperTurn, type Pack } from '@/lib/helper';
import { useT, type StringKey } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Fonts, Radius, Space, useTheme } from '@/lib/theme';
import { DashSprite } from './dash';
import { DASH_W, DashBuddy, type Lane } from './dash-buddy';
import { DashIntro } from './dash-intro';
import { Icon } from './icons';
import { Tap } from './tap';
import { Button, Text } from './ui';
import { useLayout } from './use-layout';

/** Screens with the bottom tab bar on phones; the help button sits above it there. */
const TAB_SCREENS = ['/home', '/profile', '/schools', '/advice', '/email'];
/** Height of the phone tab bar, without the bottom safe area. */
const TAB_BAR = 58;
/** Width of the side menu on computers. */
const SIDE_MENU = 220;

/** How long nobody has to touch the screen before Dash asks if they need help. */
const IDLE_MS = 20_000;
/** How long Dash waits for an answer before going back to hopping around. */
const ASK_MS = 12_000;
/** After asking, Dash waits this long before asking again: longer if told "Not now". */
const AGAIN_MS = 4 * 60_000;
const NOT_NOW_MS = 10 * 60_000;

const ERRORS: Record<HelperError, StringKey> = {
  daily_limit: 'h_err_daily',
  slow_down: 'h_err_slow',
  busy: 'h_err_busy',
  not_configured: 'h_err_off',
  no_answer: 'h_err_no_answer',
  network: 'h_err_net',
  unreachable: 'h_err_reach',
  need_pack: 'h_pack_web',
};

/** Starter questions, picked for where the helper was opened. */
function starters(screen: string): StringKey[] {
  if (screen === 'coach-page') return ['h_q_coach_contact', 'h_q_coach_verified'];
  if (screen === 'sign-up' || screen === 'log-in' || screen === 'new-password') return ['h_q_signin', 'h_q_profile'];
  if (screen === 'schools' || screen === 'advice') return ['h_q_schools', 'h_q_verify', 'h_q_email'];
  if (screen === 'email') return ['h_q_email', 'h_q_verify', 'h_q_schools'];
  return ['h_q_profile', 'h_q_verify', 'h_q_email'];
}

/**
 * The floating help button and its chat panel. A small AI helper answers questions about using
 * the app. The conversation stays while the app is open and is not saved anywhere.
 */
export function Helper() {
  const path = usePathname();
  const { c } = useTheme();
  const { t, lang } = useT();
  const { wide, width } = useLayout();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<HelperTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<HelperError | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { state, set } = useStore();
  const [asking, setAsking] = useState(false);
  const [resting, setResting] = useState(false);
  const keyboard = useKeyboardShown();
  const [left, setLeft] = useState<HelperLeft | null>(null);
  const [pack, setPack] = useState<Pack | null>(null);
  const [paying, setPaying] = useState(false);
  const [payFailed, setPayFailed] = useState(false);
  const [thanks, setThanks] = useState(false);

  // Back from Stripe's payment page: open the chat and say thanks.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search);
    const result = q.get('pack');
    if (!result) return;
    q.delete('pack');
    const rest = q.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    if (result === 'done') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- runs once, when coming back from Stripe
      setThanks(true);
      setOpen(true);
    }
  }, []);

  const screen = helperScreen(path);
  // Counselors confirming grades and the sign-in hand-off page don't need it.
  const hidden = path.startsWith('/verify/') || path.startsWith('/auth-callback');

  // Dash hops around the athlete's own tabs. He hides while the chat is open or the keyboard is up.
  const onTabScreen = TAB_SCREENS.some((s) => path.startsWith(s));
  const canShowDash = !hidden && !open && !keyboard && onTabScreen && state.signedIn && state.dash;
  // The first time someone signs in, Dash pops out of a glowing light to say hello.
  const meId = state.demo ? 'demo' : state.userId ?? '';
  const meeting = canShowDash && !!meId && !state.dashMet.includes(meId);
  const showDash = canShowDash && !meeting;
  // Every few minutes, after a quiet spell, he stops and asks if they need a hand.
  const restFor = (ms: number) => {
    setAsking(false);
    setResting(true);
    setTimeout(() => setResting(false), ms);
  };
  useIdle(IDLE_MS, showDash && !asking && !resting, path, () => setAsking(true));
  useEffect(() => {
    if (!asking) return;
    const away = setTimeout(() => {
      setAsking(false);
      setResting(true);
      setTimeout(() => setResting(false), AGAIN_MS);
    }, ASK_MS);
    return () => clearTimeout(away);
  }, [asking]);

  useEffect(() => {
    if (open) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [open, turns, busy, error]);

  if (hidden) return null;

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const next: HelperTurn[] = [...turns, { role: 'user', text: q }];
    setTurns(next);
    setDraft('');
    setError(null);
    setBusy(true);
    const r = await askHelper(next, lang, screen);
    setBusy(false);
    if ('reply' in r) {
      setTurns([...next, { role: 'assistant', text: r.reply }]);
      setLeft(r.left);
      setThanks(false);
    } else {
      if (r.error === 'need_pack' && !pack) packPrice().then((p) => (p ? setPack(p) : setPayFailed(true)));
      // Give the question back so it can be sent again.
      setTurns(turns);
      setDraft(q);
      setError(r.error);
    }
  };

  const buyPack = async () => {
    setPaying(true);
    setPayFailed(false);
    const r = await startPackCheckout();
    if ('url' in r && typeof window !== 'undefined') window.location.assign(r.url);
    else {
      setPaying(false);
      setPayFailed(true);
    }
  };

  const onTabs = !wide && onTabScreen;
  const bottom = (onTabs ? TAB_BAR : 0) + insets.bottom + Space.lg;
  // Dash runs along the bottom, from the left edge (past the side menu on computers) up to the help button.
  const helpWidth = wide ? 110 : 50;
  const lane: Lane = {
    minX: (wide ? SIDE_MENU : 0) + Space.lg,
    maxX: width - (wide ? Space.xl : Space.lg) - helpWidth - Space.md - DASH_W,
    bottom: wide ? Space.xl : bottom - Space.lg + 4,
    width,
  };

  const panel = (
    <View
      style={{
        flex: 1,
        backgroundColor: c.surface,
        borderTopLeftRadius: Radius.lg + 4,
        borderTopRightRadius: Radius.lg + 4,
        borderBottomLeftRadius: wide ? Radius.lg + 4 : 0,
        borderBottomRightRadius: wide ? Radius.lg + 4 : 0,
        borderWidth: 1,
        borderColor: c.line,
        overflow: 'hidden',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.lg, paddingBottom: Space.md, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <DashSprite pixel={1.15} />
        </View>
        <Text kind="h2" style={{ flex: 1 }}>{t('h_title')}</Text>
        {turns.length > 0 && !busy && (
          <Tap accessibilityRole="button" onPress={() => { setTurns([]); setError(null); }} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Text kind="small" color={c.accent} style={{ fontFamily: Fonts.semibold }}>{t('h_clear')}</Text>
          </Tap>
        )}
        <Tap accessibilityRole="button" accessibilityLabel={t('h_close')} onPress={() => setOpen(false)} style={{ padding: 6 }}>
          <Icon name="close" size={20} color={c.muted} />
        </Tap>
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: Space.lg, gap: Space.md }}>
        <Text kind="small" muted>{t('h_lead')}</Text>
        {turns.length === 0 && (
          <View style={{ gap: Space.sm, alignItems: 'flex-start' }}>
            {starters(screen).map((k) => (
              <Tap
                key={k}
                accessibilityRole="button"
                onPress={() => send(t(k))}
                style={{ borderWidth: 1, borderColor: c.accent, borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 8 }}>
                <Text kind="small" color={c.accent} style={{ fontFamily: Fonts.semibold }}>{t(k)}</Text>
              </Tap>
            ))}
          </View>
        )}
        {turns.map((m, i) => {
          const mine = m.role === 'user';
          return (
            <View
              key={i}
              style={{
                alignSelf: mine ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
                backgroundColor: mine ? c.accent : c.chip2,
                borderRadius: Radius.lg,
                borderBottomRightRadius: mine ? 4 : Radius.lg,
                borderBottomLeftRadius: mine ? Radius.lg : 4,
                paddingHorizontal: 13,
                paddingVertical: 9,
              }}>
              <Text selectable color={mine ? c.onAccent : c.ink}>{m.text}</Text>
            </View>
          );
        })}
        {busy && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
            <ActivityIndicator size="small" color={c.muted} />
            <Text kind="small" muted>{t('h_thinking')}</Text>
          </View>
        )}
        {thanks && !busy && (
          <View style={{ backgroundColor: c.chip2, borderRadius: Radius.md, padding: Space.md }}>
            <Text kind="small">{t('h_pack_thanks')}</Text>
          </View>
        )}
        {error === 'need_pack' && Platform.OS === 'web' ? (
          <View style={{ backgroundColor: c.chip2, borderRadius: Radius.md, padding: Space.md, gap: Space.sm }}>
            {pack ? (
              <>
                <Text kind="small">{t('h_pack_need', { n: pack.questions, price: packCost(pack, lang) })}</Text>
                <Button
                  small
                  title={t('h_pack_buy', { n: pack.questions, price: packCost(pack, lang) })}
                  onPress={buyPack}
                  disabled={paying}
                />
                <Text kind="small" muted>{t('h_pack_parent')}</Text>
                {payFailed && <Text kind="small" color={c.warn}>{t('h_pack_failed')}</Text>}
              </>
            ) : payFailed ? (
              <Text kind="small" color={c.warn}>{t('h_pack_failed')}</Text>
            ) : (
              <ActivityIndicator size="small" color={c.muted} />
            )}
          </View>
        ) : error ? (
          <View style={{ backgroundColor: c.warnSoft, borderRadius: Radius.md, padding: Space.md }}>
            <Text kind="small" color={c.warn}>{t(ERRORS[error])}</Text>
          </View>
        ) : left && !busy && turns.length > 0 && (left.free || left.paid !== null) ? (
          <Text kind="small" muted style={{ alignSelf: 'center' }}>
            {left.free ? t('h_left_free', { n: left.free }) : t('h_left_paid', { n: left.paid ?? 0 })}
          </Text>
        ) : null}
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: Space.sm,
          padding: Space.md,
          paddingBottom: wide ? Space.md : Math.max(insets.bottom, Space.md),
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t('h_placeholder')}
          placeholderTextColor={c.placeholder}
          multiline
          maxLength={1200}
          onSubmitEditing={() => send(draft)}
          submitBehavior={Platform.OS === 'web' ? 'submit' : undefined}
          returnKeyType="send"
          style={{
            flex: 1,
            maxHeight: 110,
            minHeight: 42,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: Radius.md,
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 10,
            fontFamily: Fonts.body,
            fontSize: 15,
            color: c.ink,
            backgroundColor: c.bg,
          }}
        />
        <Tap
          accessibilityRole="button"
          accessibilityLabel={t('h_send')}
          disabled={busy || !draft.trim()}
          onPress={() => send(draft)}
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: c.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: busy || !draft.trim() ? 0.45 : 1,
          }}>
          <Icon name="send" size={20} color={c.onAccent} />
        </Tap>
      </View>
    </View>
  );

  return (
    <>
      {meeting && <DashIntro onDone={() => set({ dashMet: [...state.dashMet, meId] })} />}
      {showDash && (
        <DashBuddy
          lane={lane}
          asking={asking}
          onYes={() => {
            restFor(AGAIN_MS);
            setOpen(true);
          }}
          onNo={() => restFor(NOT_NOW_MS)}
        />
      )}
      {!open && (
        <Tap
          accessibilityRole="button"
          accessibilityLabel={t('h_open')}
          onPress={() => setOpen(true)}
          style={{
            position: 'absolute',
            right: wide ? Space.xl : Space.lg,
            bottom: wide ? Space.xl : bottom,
            height: 50,
            minWidth: 50,
            paddingHorizontal: wide ? 18 : 0,
            borderRadius: 25,
            backgroundColor: c.accent,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            shadowColor: '#000',
            shadowOpacity: 0.2,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          }}>
          <Icon name="help" size={24} color={c.onAccent} />
          {wide && <Text kind="bold" color={c.onAccent}>{t('h_open')}</Text>}
        </Tap>
      )}
      <Modal
        visible={open}
        transparent
        animationType={wide ? 'fade' : 'slide'}
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
        navigationBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={{ flex: 1, backgroundColor: 'rgba(6, 11, 21, 0.35)' }}>
            {/* Tapping outside the panel closes it. */}
            <Pressable accessibilityLabel={t('h_close')} onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} />
            {wide ? (
              <View style={{ position: 'absolute', right: Space.xl, bottom: Space.xl, width: 400, height: 600, maxHeight: '90%' }}>{panel}</View>
            ) : (
              <View style={{ flex: 1, marginTop: insets.top + 40 }}>{panel}</View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

