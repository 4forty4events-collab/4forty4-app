import React, { useEffect, useRef } from 'react';
import { Animated, Pressable } from 'react-native';
import { dur, ease, travel, ND, staggerDelay } from '../../lib/motion';
import { useReducedMotion } from '../../lib/theme';

// Motion primitives. Every one of them is a plain View under Reduce Motion.

// Arrives once, when first mounted: fades in and rises a few pixels. `index` staggers
// a group (a list loading in), capped so a long list never makes the last row wait.
export function Appear({ index = 0, distance = travel.item, style, children, ...rest }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return undefined; }
    const a = Animated.timing(v, { toValue: 1, duration: dur.enter, delay: staggerDelay(index), easing: ease.enter, useNativeDriver: ND });
    a.start();
    return () => a.stop();
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = reduced ? null : { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] };
  return <Animated.View style={[style, anim]} {...rest}>{children}</Animated.View>;
}

// Touch feedback: the pressed thing gives slightly under the finger, and comes back.
// Use for things that are a single target (cards, rows, primary buttons).
export function PressableScale({ style, children, scaleTo = 0.97, onPressIn, onPressOut, disabled, ...rest }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  const to = (toValue, d, e) => Animated.timing(v, { toValue, duration: d, easing: e, useNativeDriver: ND }).start();
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => { if (!reduced && !disabled) to(scaleTo, dur.press, ease.standard); onPressIn?.(e); }}
      onPressOut={(e) => { if (!reduced) to(1, dur.release, ease.enter); onPressOut?.(e); }}
      style={(s) => (typeof style === 'function' ? style(s) : style)}
    >
      {(s) => (
        <Animated.View style={reduced ? null : { transform: [{ scale: v }] }}>
          {typeof children === 'function' ? children(s) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}

// A value that "lands" each time `trigger` changes to a truthy state: a save, a vote,
// a count going up. Returns an animated scale to apply to the mark that changed.
export function usePop(trigger) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced || !trigger) return;
    v.setValue(0.82);
    Animated.timing(v, { toValue: 1, duration: dur.emphasis, easing: ease.settle, useNativeDriver: ND }).start();
  }, [trigger]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

// The slow breath for things happening now. Stops under Reduce Motion and when `on` is false.
export function useBreath(on = true, low = 0.45) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced || !on) { v.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: low, duration: dur.breathe, easing: ease.breathe, useNativeDriver: ND }),
      Animated.timing(v, { toValue: 1, duration: dur.breathe, easing: ease.breathe, useNativeDriver: ND }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced, on, low]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

// Cross-fade between two states of the same region (list ↔ map, tab panels): the new
// content arrives with a short fade so the change is seen, not jumped.
export function FadeSwap({ swapKey, style, children }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: dur.enter, easing: ease.enter, useNativeDriver: ND }).start();
  }, [swapKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, reduced ? null : { opacity: v }]}>{children}</Animated.View>;
}
