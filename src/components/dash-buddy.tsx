import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { Carrot, DASH_COLS, DASH_ROWS, DashSprite, Heart, type DashFace } from './dash';
import { Icon } from './icons';
import { Tap } from './tap';
import { Text } from './ui';

/** Size of one of Dash's pixels on screen. */
const PIXEL = 2.5;
export const DASH_W = DASH_COLS * PIXEL;
export const DASH_H = DASH_ROWS * PIXEL;
/** How fast Dash runs, in screen points per second. */
const SPEED = 110;
/** How long he rests between runs, at random between these. */
const REST_MIN = 3500;
const REST_MAX = 8000;
const BUBBLE_W = 230;
const native = Platform.OS !== 'web';
/** How often he does a little antic instead of just running to the next spot. */
const ANTIC_CHANCE = 0.55;

/** Little things Dash does now and then, so he feels alive. */
const ANTICS = ['eat', 'nap', 'squeak', 'look', 'spin', 'love', 'dance', 'stretch'] as const;
type Antic = (typeof ANTICS)[number];
/** How long each antic lasts. */
const ANTIC_MS: Record<Antic, number> = { eat: 3400, nap: 6000, squeak: 2200, look: 2600, spin: 900, love: 2200, dance: 2600, stretch: 1800 };
const SAYINGS = ['dash_say_squeak', 'dash_say_hop', 'dash_say_zoom', 'dash_say_snack', 'dash_say_hi'] as const;

/** Things that float up from Dash and fade, like Zzz, hearts or music notes. */
function Floaters({ items, left, every = 600 }: { items: ReactNode[]; left: number; every?: number }) {
  const [rise] = useState(() => items.map(() => new Animated.Value(0)));
  useEffect(() => {
    const loops = rise.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * every),
          Animated.timing(v, { toValue: 1, duration: every * items.length, easing: Easing.out(Easing.quad), useNativeDriver: native }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: native }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [rise, every, items.length]);
  return (
    <>
      {items.map((item, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: left + i * 7,
            top: -4,
            opacity: rise[i].interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateY: rise[i].interpolate({ inputRange: [0, 1], outputRange: [0, -34] }) }],
          }}>
          {item}
        </Animated.View>
      ))}
    </>
  );
}

export type Lane = {
  /** Leftmost and rightmost x where Dash may stand, so he never walks under the help button. */
  minX: number;
  maxX: number;
  /** Distance of his feet from the bottom of the screen. */
  bottom: number;
  /** Screen width, to keep the question bubble on screen. */
  width: number;
};

/**
 * Dash running and hopping back and forth along the bottom of the screen. While he roams,
 * touches pass straight through him, so he never blocks a button. When `asking` is true he stops
 * and asks if the person needs a hand; only then can he and his bubble be tapped.
 */
export function DashBuddy({ lane, asking, onYes, onNo }: { lane: Lane; asking: boolean; onYes: () => void; onNo: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const [x] = useState(() => new Animated.Value(lane.maxX));
  const [hop] = useState(() => new Animated.Value(0));
  const [spot, setSpot] = useState(lane.maxX);
  const [facingLeft, setFacingLeft] = useState(true);
  const [still, setStill] = useState(false);
  const [antic, setAntic] = useState<Antic | null>(null);
  const [face, setFace] = useState<DashFace>('open');
  const [bites, setBites] = useState(0);
  const [saying, setSaying] = useState<(typeof SAYINGS)[number]>('dash_say_squeak');
  const [spin] = useState(() => new Animated.Value(0));
  const [stretch] = useState(() => new Animated.Value(1));
  // In development, `__dashDo('eat')` in the browser console makes him do an antic, to try them out.
  useEffect(() => {
    if (!__DEV__) return;
    (globalThis as { __dashDo?: (a: Antic) => void }).__dashDo = (a) => setAntic(a);
  }, []);
  /** Asking for help interrupts whatever he is doing. */
  const doing = asking ? null : antic;
  /** After an antic he always runs next, so he doesn't stand around too long. */
  const justDid = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => alive && setStill(reduce));
    return () => {
      alive = false;
    };
  }, []);

  // If the screen gets narrower, step back inside the lane.
  const here = Math.min(Math.max(spot, lane.minX), lane.maxX);
  useEffect(() => {
    x.setValue(here);
  }, [here, x]);

  // Roam: rest a few seconds, then either do a little antic or run to a new spot in chunky 8-bit hops.
  // Stops while asking.
  useEffect(() => {
    if (asking || still || antic || lane.maxX <= lane.minX) return;
    let hopTimer: ReturnType<typeof setInterval> | undefined;
    let run: Animated.CompositeAnimation | undefined;
    const rest = setTimeout(
      () => {
        if (!justDid.current && Math.random() < ANTIC_CHANCE) {
          justDid.current = true;
          setSaying(SAYINGS[Math.floor(Math.random() * SAYINGS.length)]);
          setAntic(ANTICS[Math.floor(Math.random() * ANTICS.length)]);
          return;
        }
        justDid.current = false;
        const to = lane.minX + Math.random() * (lane.maxX - lane.minX);
        setFacingLeft(to < here);
        let up = false;
        hopTimer = setInterval(() => {
          up = !up;
          hop.setValue(up ? -10 : 0);
        }, 160);
        run = Animated.timing(x, {
          toValue: to,
          duration: (Math.abs(to - here) / SPEED) * 1000,
          easing: Easing.linear,
          useNativeDriver: native,
        });
        run.start(() => {
          if (hopTimer) clearInterval(hopTimer);
          hop.setValue(0);
          setSpot(to);
        });
      },
      REST_MIN + Math.random() * (REST_MAX - REST_MIN),
    );
    return () => {
      clearTimeout(rest);
      if (hopTimer) clearInterval(hopTimer);
      run?.stop();
      hop.setValue(0);
    };
  }, [asking, still, antic, lane.minX, lane.maxX, here, x, hop]);

  // Blink now and then while standing around.
  useEffect(() => {
    if (still || antic) return;
    const tick = setInterval(() => {
      setFace('shut');
      setTimeout(() => setFace('open'), 140);
    }, 3200 + Math.random() * 1500);
    return () => clearInterval(tick);
  }, [still, antic]);

  // Play the antic, then go back to roaming.
  useEffect(() => {
    const antic = doing;
    if (!antic) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    const ticks: ReturnType<typeof setInterval>[] = [];
    const every = (ms: number, f: () => void) => ticks.push(setInterval(f, ms));
    let anim: Animated.CompositeAnimation | undefined;
    const go = (a: Animated.CompositeAnimation) => {
      anim = a;
      a.start();
    };
    const t = (v: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native });

    if (antic === 'eat') {
      // Munch munch: the carrot gets shorter with each bite.
      let open = true;
      every(220, () => {
        open = !open;
        setFace(open ? 'open' : 'chew');
      });
      later(1100, () => setBites(1));
      later(2200, () => setBites(2));
    } else if (antic === 'nap') {
      // Slow breathing.
      go(Animated.loop(Animated.sequence([t(stretch, 0.94, 900), t(stretch, 1, 900)])));
    } else if (antic === 'squeak') {
      go(Animated.sequence([t(hop, -14, 140), t(hop, 0, 160)]));
    } else if (antic === 'look') {
      // Looks one way, then the other.
      later(500, () => setFacingLeft((f) => !f));
      later(1100, () => setFace('shut'));
      later(1250, () => setFace('open'));
      later(1700, () => setFacingLeft((f) => !f));
    } else if (antic === 'spin') {
      spin.setValue(0);
      go(Animated.parallel([
        Animated.timing(spin, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        Animated.sequence([t(hop, -28, 350), t(hop, 0, 350)]),
      ]));
    } else if (antic === 'dance') {
      let left = true;
      every(230, () => {
        left = !left;
        spin.setValue(left ? -0.03 : 0.03);
        hop.setValue(left ? 0 : -4);
      });
    } else if (antic === 'stretch') {
      go(Animated.sequence([t(stretch, 1.16, 500), Animated.delay(500), t(stretch, 1, 400)]));
    }

    later(ANTIC_MS[antic], () => setAntic(null));
    return () => {
      timers.forEach(clearTimeout);
      ticks.forEach(clearInterval);
      anim?.stop();
      spin.setValue(0);
      stretch.setValue(1);
      hop.setValue(0);
      setFace('open');
      setBites(0);
    };
  }, [doing, hop, spin, stretch]);


  // While asking, he bounces on the spot to get attention.
  useEffect(() => {
    if (!asking || still) return;
    let up = false;
    const tick = setInterval(() => {
      up = !up;
      hop.setValue(up ? -8 : 0);
    }, 380);
    return () => {
      clearInterval(tick);
      hop.setValue(0);
    };
  }, [asking, still, hop]);

  // His headband ribbon flies out behind him, so flip him to run right.
  const sprite = (
    <View>
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [-1, 1], outputRange: ['-360deg', '360deg'] }) }] }}>
        <Animated.View style={{ transformOrigin: 'bottom', transform: [{ scaleY: stretch }, { scaleX: facingLeft ? 1 : -1 }] }}>
          <DashSprite pixel={PIXEL} face={doing === 'nap' || doing === 'love' || doing === 'stretch' ? 'shut' : face} />
        </Animated.View>
      </Animated.View>
      {doing === 'eat' && (
        // Held up to his mouth, tip first. As he bites, it stays at his mouth and gets shorter.
        <View style={{ position: 'absolute', left: (9 - bites) * PIXEL, top: (10 + bites * 2) * PIXEL }}>
          <Carrot pixel={PIXEL} bites={bites} />
        </View>
      )}
      {doing === 'nap' && (
        <Floaters
          left={DASH_W * 0.65}
          every={700}
          items={['z', 'z', 'Z'].map((z, i) => (
            <Text key={i} kind="bold" color={c.accent} style={{ fontSize: 11 + i * 3 }}>{z}</Text>
          ))}
        />
      )}
      {doing === 'love' && <Floaters left={DASH_W * 0.2} every={500} items={[0, 1, 2].map((i) => <Heart key={i} pixel={2} />)} />}
      {doing === 'dance' && (
        <Floaters
          left={DASH_W * 0.15}
          every={500}
          items={['♪', '♫', '♪'].map((n, i) => (
            <Text key={i} kind="bold" color={c.accent} style={{ fontSize: 14 }}>{n}</Text>
          ))}
        />
      )}
      {doing === 'squeak' && (
        <View
          style={{
            position: 'absolute',
            bottom: DASH_H + 6,
            left: DASH_W / 2 - 10,
            backgroundColor: c.surface,
            borderWidth: 2,
            borderColor: c.ink,
            paddingHorizontal: 7,
            paddingVertical: 3,
          }}>
          <Text kind="bold" style={{ fontSize: 12, lineHeight: 16 }} numberOfLines={1}>{t(saying)}</Text>
        </View>
      )}
    </View>
  );

  const bubbleLeft = Math.min(Math.max(here + DASH_W / 2 - BUBBLE_W / 2, 12), lane.width - BUBBLE_W - 12);

  return (
    <>
      {asking && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            left: bubbleLeft,
            bottom: lane.bottom + DASH_H + 10,
            width: BUBBLE_W,
            backgroundColor: c.surface,
            borderWidth: 3,
            borderColor: c.red,
            padding: 12,
            gap: 10,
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
      )}
      <Animated.View
        accessibilityElementsHidden={!asking}
        importantForAccessibility={asking ? 'auto' : 'no-hide-descendants'}
        style={{
          position: 'absolute',
          left: 0,
          bottom: lane.bottom,
          pointerEvents: asking ? 'box-none' : 'none',
          transform: [{ translateX: x }, { translateY: hop }],
        }}>
        {asking ? (
          <Tap accessibilityRole="button" accessibilityLabel={t('h_dash_yes')} onPress={onYes} shrink={false}>
            {sprite}
          </Tap>
        ) : (
          <View style={{ pointerEvents: 'none' }}>{sprite}</View>
        )}
      </Animated.View>
    </>
  );
}
