import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIdle } from '@/lib/activity';
import { askHelper, helperScreen, type HelperError, type HelperTurn } from '@/lib/helper';
import { useT, type StringKey } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Fonts, Radius, Space, useTheme } from '@/lib/theme';
import { DashSprite } from './dash';
import { Icon } from './icons';
import { Tap } from './tap';
import { Text } from './ui';
import { useLayout } from './use-layout';

/** Screens with the bottom tab bar on phones; the help button sits above it there. */
const TAB_SCREENS = ['/home', '/profile', '/schools', '/advice', '/email'];
/** Height of the phone tab bar, without the bottom safe area. */
const TAB_BAR = 58;

/** How long nobody has to touch the screen before Dash offers help. */
const IDLE_MS = 20_000;
/** How long Dash waits for an answer before hopping away on his own. */
const NUDGE_MS = 12_000;

const today = () => new Date().toISOString().slice(0, 10);

const ERRORS: Record<HelperError, StringKey> = {
  daily_limit: 'h_err_daily',
  slow_down: 'h_err_slow',
  busy: 'h_err_busy',
  not_configured: 'h_err_off',
  no_answer: 'h_err_no_answer',
  network: 'h_err_net',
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
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<HelperTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<HelperError | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { state, set } = useStore();
  const [nudge, setNudge] = useState<string | null>(null);

  const screen = helperScreen(path);
  // Counselors confirming grades and the sign-in hand-off page don't need it.
  const hidden = path.startsWith('/verify/') || path.startsWith('/auth-callback');

  // Dash hops in at most once a day, only on the athlete's own tabs, and only after a quiet spell.
  const onTabScreen = TAB_SCREENS.some((s) => path.startsWith(s));
  const mayNudge = !hidden && !open && onTabScreen && state.signedIn && state.dash && state.dashAskedOn !== today();
  useIdle(IDLE_MS, mayNudge, path, () => {
    setNudge(path);
    set({ dashAskedOn: today() });
  });
  // Dash only stays on the screen he hopped onto, and leaves on his own after a few seconds.
  const showNudge = nudge === path && state.dash && !open;
  useEffect(() => {
    if (!nudge) return;
    const away = setTimeout(() => setNudge(null), NUDGE_MS);
    return () => clearTimeout(away);
  }, [nudge]);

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
    if ('reply' in r) setTurns([...next, { role: 'assistant', text: r.reply }]);
    else {
      // Give the question back so it can be sent again.
      setTurns(turns);
      setDraft(q);
      setError(r.error);
    }
  };

  const onTabs = !wide && onTabScreen;
  const bottom = (onTabs ? TAB_BAR : 0) + insets.bottom + Space.lg;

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
        {error && (
          <View style={{ backgroundColor: c.warnSoft, borderRadius: Radius.md, padding: Space.md }}>
            <Text kind="small" color={c.warn}>{t(ERRORS[error])}</Text>
          </View>
        )}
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
      {showNudge && (
        <DashNudge
          right={wide ? Space.xl : Space.lg}
          bottom={(wide ? Space.xl : bottom) + 58}
          onYes={() => {
            setNudge(null);
            setOpen(true);
          }}
          onNo={() => setNudge(null)}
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

/**
 * Dash hopping above the help button with one short question. The area around him lets touches
 * through, so he never blocks a button; he leaves after a few seconds on his own.
 */
function DashNudge({ right, bottom, onYes, onNo }: { right: number; bottom: number; onYes: () => void; onNo: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const [hop] = useState(() => new Animated.Value(0));

  // Chunky two-frame hops, like an old video game. Skipped when "Reduce motion" is on.
  useEffect(() => {
    let up = false;
    let tick: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce || cancelled) return;
        tick = setInterval(() => {
          up = !up;
          hop.setValue(up ? -8 : 0);
        }, 380);
      });
    return () => {
      cancelled = true;
      if (tick) clearInterval(tick);
    };
  }, [hop]);

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right, bottom, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
      <View
        accessibilityLiveRegion="polite"
        style={{
          width: 220,
          backgroundColor: c.surface,
          borderWidth: 3,
          borderColor: c.red,
          padding: 12,
          gap: 10,
          marginBottom: 30,
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Text kind="bold" style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>{t('h_dash_hi')}</Text>
          <Tap accessibilityRole="button" accessibilityLabel={t('h_close')} onPress={onNo} hitSlop={10} style={{ padding: 2 }}>
            <Icon name="close" size={16} color={c.muted} />
          </Tap>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tap accessibilityRole="button" onPress={onYes} style={{ flex: 1, backgroundColor: c.accent, paddingVertical: 8, alignItems: 'center' }}>
            <Text kind="bold" color={c.onAccent} style={{ fontSize: 13 }}>{t('h_dash_yes')}</Text>
          </Tap>
          <Tap accessibilityRole="button" onPress={onNo} style={{ flex: 1, borderWidth: 1, borderColor: c.line, paddingVertical: 8, alignItems: 'center' }}>
            <Text kind="bold" style={{ fontSize: 13 }}>{t('h_dash_no')}</Text>
          </Tap>
        </View>
      </View>
      <Tap accessibilityRole="button" accessibilityLabel={t('h_dash_yes')} onPress={onYes}>
        <Animated.View style={{ transform: [{ translateY: hop }] }}>
          <DashSprite pixel={3} />
        </Animated.View>
      </Tap>
    </View>
  );
}
