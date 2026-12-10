import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * When the person last touched, clicked, typed or scrolled, so Dash only offers help
 * to someone who seems stuck, never to someone who is busy.
 */
let lastActive = Date.now();

export function markActive() {
  lastActive = Date.now();
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  for (const name of ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']) {
    window.addEventListener(name, markActive, { capture: true, passive: true });
  }
}

/** True while someone is typing: the keyboard is up on a phone, or a text box has focus on the web. */
export function isTyping() {
  if (Platform.OS === 'web') {
    const el = typeof document !== 'undefined' ? document.activeElement : null;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable);
  }
  return Keyboard.isVisible();
}

/**
 * Calls `onIdle` once nobody has touched the screen for `ms` while `enabled`.
 * `resetKey` (for example the screen's address) restarts the wait.
 */
export function useIdle(ms: number, enabled: boolean, resetKey: string, onIdle: () => void) {
  const callback = useRef(onIdle);
  useEffect(() => {
    callback.current = onIdle;
  });
  useEffect(() => {
    markActive();
  }, [resetKey]);
  useEffect(() => {
    if (!enabled) return;
    const tick = setInterval(() => {
      if (Date.now() - lastActive >= ms && !isTyping()) {
        clearInterval(tick);
        callback.current();
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [ms, enabled, resetKey]);
}

/** True while the on-screen keyboard is up on a phone. Always false on the web. */
export function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}
