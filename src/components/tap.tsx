import {
  Platform,
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/** How much a tappable thing fades and shrinks while a finger or mouse is pressing it. */
const PRESSED_OPACITY = 0.7;
const PRESSED_SCALE = 0.97;
/** How much it fades while a mouse hovers over it on the web. */
const HOVER_OPACITY = 0.85;

const web = Platform.OS === 'web';

/** On the web, ease the change in and out and show the hand cursor. */
const webBase = web
  ? ({ cursor: 'pointer', transitionProperty: 'opacity, transform', transitionDuration: '120ms', transitionTimingFunction: 'ease-out' } as unknown as ViewStyle)
  : null;

export type TapProps = PressableProps & {
  /** Set false for large surfaces where shrinking looks odd; they still fade. */
  shrink?: boolean;
};

/**
 * Drop-in replacement for React Native's Pressable that gives every button, tab and
 * tappable card the same visible feedback: it fades and shrinks slightly while pressed,
 * and fades a little on mouse hover on the web. Works the same in light and dark mode
 * because it changes opacity rather than color.
 */
export function Tap({ style, disabled, shrink = true, ...rest }: TapProps) {
  return (
    <Pressable
      disabled={disabled}
      {...rest}
      style={(state) => {
        const own = typeof style === 'function' ? style(state) : style;
        const { pressed, hovered } = state as PressableStateCallbackType & { hovered?: boolean };
        let feedback: StyleProp<ViewStyle> = null;
        if (!disabled && pressed) {
          feedback = { opacity: PRESSED_OPACITY, transform: shrink ? [{ scale: PRESSED_SCALE }] : undefined };
        } else if (!disabled && hovered) {
          feedback = { opacity: HOVER_OPACITY };
        }
        return [webBase, disabled && web ? ({ cursor: 'default' } as unknown as ViewStyle) : null, own, feedback];
      }}
    />
  );
}
