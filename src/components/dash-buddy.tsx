import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { DASH_COLS, DASH_ROWS, DashSprite } from './dash';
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

  // Roam: rest a few seconds, then run to a new spot in chunky 8-bit hops. Stops while asking.
  useEffect(() => {
    if (asking || still || lane.maxX <= lane.minX) return;
    let hopTimer: ReturnType<typeof setInterval> | undefined;
    let run: Animated.CompositeAnimation | undefined;
    const rest = setTimeout(
      () => {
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
  }, [asking, still, lane.minX, lane.maxX, here, x, hop]);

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
    <View style={{ transform: [{ scaleX: facingLeft ? 1 : -1 }] }}>
      <DashSprite pixel={PIXEL} />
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
