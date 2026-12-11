import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, useWindowDimensions, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { Space, useTheme } from '@/lib/theme';
import { DASH_COLS, DASH_ROWS, DashSprite, type DashFace } from './dash';
import { Tap } from './tap';
import { Button, Text } from './ui';

const native = Platform.OS !== 'web';
/** Dash is drawn bigger for his big hello. */
const PIXEL = 4;
const DASH_W = DASH_COLS * PIXEL;
const DASH_H = DASH_ROWS * PIXEL;
const ORB = 46;
const CARD_W = 290;
const SPARKS = 10;

/**
 * The first time someone signs in, a glowing light floats around the screen. Tapping it makes it
 * burst, and Dash pops out of it to say hello.
 */
export function DashIntro({ onDone }: { onDone: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<'light' | 'pop' | 'hello'>('light');
  const [still, setStill] = useState(false);
  const [face, setFace] = useState<DashFace>('open');
  // Where the light is, from 0 to 1 across its floating area.
  const [ax] = useState(() => new Animated.Value(0.5));
  const [ay] = useState(() => new Animated.Value(0.3));
  const [pulse] = useState(() => new Animated.Value(0));
  const [burst] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(0));
  const [move] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
  const [from, setFrom] = useState({ x: width / 2, y: height * 0.35 });

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => alive && setStill(reduce));
    return () => {
      alive = false;
    };
  }, []);

  // The light drifts around in loops and glows.
  useEffect(() => {
    if (phase !== 'light' || still) return;
    const wave = (v: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
          Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        ]),
      );
    const loops = [wave(ax, 2600), wave(ay, 1900), wave(pulse, 700)];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [phase, still, ax, ay, pulse]);

  // Saying hello: bounce and blink.
  useEffect(() => {
    if (phase !== 'hello' || still) return;
    const bounce = Animated.loop(
      Animated.sequence([
        Animated.timing(hop, { toValue: -10, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.timing(hop, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: native }),
        Animated.delay(900),
      ]),
    );
    bounce.start();
    const blink = setInterval(() => {
      setFace('shut');
      setTimeout(() => setFace('open'), 150);
    }, 2600);
    return () => {
      bounce.stop();
      clearInterval(blink);
    };
  }, [phase, still, hop]);

  // The light floats in the upper middle of the screen.
  const left = width * 0.2;
  const right = width * 0.8 - ORB;
  const top = height * 0.18;
  const bottom = height * 0.45;
  const lightX = ax.interpolate({ inputRange: [0, 1], outputRange: [left, right] });
  const lightY = ay.interpolate({ inputRange: [0, 1], outputRange: [top, bottom] });

  const open = () => {
    if (phase !== 'light') return;
    ax.stopAnimation((vx) =>
      ay.stopAnimation((vy) => {
        setFrom({ x: left + vx * (right - left) + ORB / 2, y: top + vy * (bottom - top) + ORB / 2 });
        setPhase('pop');
        Animated.sequence([
          Animated.timing(burst, { toValue: 1, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: native }),
          Animated.parallel([
            Animated.spring(grow, { toValue: 1, friction: 4, tension: 80, useNativeDriver: native }),
            Animated.timing(move, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
          ]),
        ]).start(() => setPhase('hello'));
      }),
    );
  };

  // Where Dash ends up: the middle of the screen, a little above center, with his card under him.
  const cardTop = Math.max(height * 0.5 - 40, DASH_H + 80);
  const endX = width / 2 - DASH_W / 2;
  const endY = cardTop - DASH_H - 12;
  const dashX = move.interpolate({ inputRange: [0, 1], outputRange: [from.x - DASH_W / 2, endX] });
  const dashY = move.interpolate({ inputRange: [0, 1], outputRange: [from.y - DASH_H / 2, endY] });

  const glow = (size: number, color: string, scale = 1) => (
    <Animated.View
      style={{
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        left: (ORB - size) / 2,
        top: (ORB - size) / 2,
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) }],
      }}
    />
  );

  return (
    <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, pointerEvents: phase === 'hello' ? 'auto' : 'box-none' }}>
      {phase === 'hello' && <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,18,32,0.35)' }} />}

      {phase !== 'hello' && (
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transform: [{ translateX: still ? (left + right) / 2 : lightX }, { translateY: still ? (top + bottom) / 2 : lightY }],
            opacity: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          }}>
          <Tap accessibilityRole="button" accessibilityLabel={t('dash_light_label')} onPress={open} hitSlop={20} shrink={false}>
            <Animated.View style={{ width: ORB, height: ORB, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }}>
              {glow(ORB + 34, 'rgba(255,176,32,0.30)', 1.3)}
              {glow(ORB, 'rgba(255,190,40,0.85)', 1.12)}
              {glow(ORB * 0.55, '#fffbe6', 1.05)}
            </Animated.View>
          </Tap>
          {phase === 'light' && (
            <View style={{ position: 'absolute', top: ORB + 14, left: ORB / 2 - 70, width: 140, alignItems: 'center', pointerEvents: 'none' }}>
              <View style={{ backgroundColor: c.surface, borderWidth: 2, borderColor: c.ink, paddingHorizontal: 8, paddingVertical: 4 }}>
                <Text kind="bold" style={{ fontSize: 13 }}>{t('dash_light')}</Text>
              </View>
            </View>
          )}
        </Animated.View>
      )}

      {/* Sparks flying out when the light bursts. */}
      {phase === 'pop' &&
        Array.from({ length: SPARKS }, (_, i) => {
          const angle = (i / SPARKS) * Math.PI * 2;
          const dist = 70 + (i % 3) * 18;
          return (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: from.x - 4,
                top: from.y - 4,
                width: 8,
                height: 8,
                backgroundColor: i % 2 ? '#ffb020' : '#ffd84d',
                pointerEvents: 'none',
                opacity: burst.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
                transform: [
                  { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * dist] }) },
                  { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * dist] }) },
                ],
              }}
            />
          );
        })}

      {phase !== 'light' && (
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            pointerEvents: 'none',
            transform: [
              { translateX: dashX },
              { translateY: Animated.add(dashY, hop) },
              { scale: grow },
              { rotate: grow.interpolate({ inputRange: [0, 1], outputRange: ['-180deg', '0deg'], extrapolate: 'clamp' }) },
            ],
          }}>
          <DashSprite pixel={PIXEL} face={face} />
        </Animated.View>
      )}

      {phase === 'hello' && (
        <View
          accessibilityViewIsModal
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            top: cardTop,
            left: Math.max(Space.lg, width / 2 - CARD_W / 2),
            width: Math.min(CARD_W, width - Space.lg * 2),
            backgroundColor: c.surface,
            borderWidth: 3,
            borderColor: c.red,
            padding: Space.lg,
            gap: Space.md,
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
          }}>
          <Text kind="bold" style={{ fontSize: 16, lineHeight: 22 }}>{t('dash_intro')}</Text>
          <Button title={t('dash_intro_go')} onPress={onDone} />
        </View>
      )}
    </View>
  );
}
