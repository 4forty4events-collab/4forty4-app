import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { Image, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { AppText, colors, fonts, radius, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { keepFocus } from '../../lib/web/keyboard';

const WEB = Platform.OS === 'web';
const mouse = () => WEB && window.matchMedia('(pointer: fine)').matches;

// The box people type in, shared by every conversation. It grows with the message up to about
// five lines (less when little of the screen is left), then scrolls inside itself. With a
// keyboard and mouse Enter sends and Shift+Enter starts a line; on a phone Enter starts a line.
export const ComposerInput = forwardRef(function ComposerInput({ value, onChangeText, onSend, style, focusOn, ...rest }, ref) {
  const el = useRef(null); const { isRTL } = useLocale(); const { height } = useWindowDimensions();
  const max = Math.max(44, Math.min(132, Math.round(height * 0.3)));
  useImperativeHandle(ref, () => el.current);
  // Choosing Reply or Edit means the next thing is writing: the box is ready for it.
  useEffect(() => { if (focusOn) el.current?.focus(); }, [focusOn]);
  useLayoutEffect(() => {
    const n = el.current; if (!WEB || !n?.style) return;
    n.style.height = '0px'; const want = n.scrollHeight + 2;
    n.style.height = `${Math.min(max, Math.max(44, want))}px`; n.style.overflowY = want > max ? 'auto' : 'hidden';
  }, [value, max]);
  return (
    <TextInput ref={el} value={value} onChangeText={onChangeText} multiline rows={1} placeholderTextColor={colors.textMute}
      onKeyPress={(e) => { const k = e.nativeEvent; if (k.key === 'Enter' && !k.shiftKey && !k.isComposing && mouse()) { e.preventDefault(); onSend(); } }}
      style={[styles.input, { maxHeight: max }, isRTL && styles.rtl, style]} {...rest} />
  );
});

export function SendButton({ onPress, disabled, busy }) {
  const { t } = useLocale();
  return (
    <Pressable {...keepFocus} accessibilityRole="button" accessibilityLabel={t('dm.send')} onPress={onPress} disabled={disabled} style={[styles.send, disabled && styles.off]}>
      {busy ? <Spinner color={colors.onAccent} size="small" /> : <Icon name="send" size={18} color={colors.onAccent} />}
    </Pressable>
  );
}

// Keeps a conversation at its newest message, unless the reader has gone up to older ones:
// then nothing moves, and a button says there is something new. `props` go on the FlatList.
export function useChatScroll(count, lastMine) {
  const ref = useRef(null); const atEnd = useRef(true); const [below, setBelow] = useState(false); const seen = useRef({ count, lastMine });
  const lastY = useRef(0); const touched = useRef(0); const heard = useRef(null);
  // On the web, the real end: the list's own scrollToEnd aims at an estimate and can stop short.
  const jump = useCallback((animated) => {
    const n = WEB ? ref.current?.getScrollableNode?.() : null;
    // Element's own scrollTo: the list puts a different one on this node.
    if (n) Element.prototype.scrollTo.call(n, { top: n.scrollHeight, behavior: animated ? 'smooth' : 'auto' }); else ref.current?.scrollToEnd?.({ animated });
  }, []);
  const toEnd = useCallback((animated = false) => { atEnd.current = true; setBelow(false); jump(animated); }, [jump]);
  useLayoutEffect(() => {
    const was = seen.current; seen.current = { count, lastMine };
    if (count <= was.count) return;
    if (atEnd.current || lastMine !== was.lastMine) requestAnimationFrame(() => toEnd()); else setBelow(true);
  }, [count, lastMine, toEnd]);
  const byHand = useCallback(() => { touched.current = Date.now(); }, []);
  const stick = () => {
    const n = WEB ? ref.current?.getScrollableNode?.() : null;
    if (n && heard.current !== n) { heard.current = n; ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach((e) => n.addEventListener(e, byHand, { passive: true })); }
    if (atEnd.current) jump(false);
  };
  const onScroll = (e) => {
    const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent;
    // Only a person going up counts as leaving. While a long conversation is still being laid
    // out, its height (and so this offset) moves by itself.
    if (c.height - l.height - o.y < 80) { atEnd.current = true; setBelow(false); } else if (o.y < lastY.current - 2 && Date.now() - touched.current < 1500) atEnd.current = false;
    lastY.current = o.y;
  };
  // Anything that changes the room there is (keyboard, a taller message box) keeps the end in view.
  return { toEnd, below, props: { ref, onScroll, onScrollBeginDrag: byHand, scrollEventThrottle: 32, onContentSizeChange: stick, onLayout: stick, keyboardShouldPersistTaps: 'handled', initialNumToRender: 30, maxToRenderPerBatch: 30 } };
}
export function NewBelow({ show, onPress }) {
  const { t } = useLocale(); if (!show) return null;
  return (
    <View style={styles.belowWrap} pointerEvents="box-none">
      <Pressable {...keepFocus} onPress={onPress} accessibilityRole="button" style={styles.below}><Icon name="chevronDown" size={16} color={colors.onAccent} /><AppText variant="label" color={colors.onAccent}>{t('dm.newBelow')}</AppText></Pressable>
    </View>
  );
}

// What I've sent that the server hasn't confirmed: shown at once, faded, then replaced by the
// stored message. One that didn't go stays with "Try again", so nothing typed is ever lost.
export function useOutbox(sendFn, messages) {
  const [items, setItems] = useState([]); const next = useRef(0); const latest = useRef(messages); latest.current = messages;
  const patch = (key, p) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const drop = (key) => setItems((l) => l.filter((x) => x.key !== key));
  const run = async (item) => {
    try { await sendFn(item.vars); drop(item.key); } catch (e) { if (item.vars.onRefused?.(e)) drop(item.key); else patch(item.key, { failed: true }); }
  };
  const push = (vars) => { const item = { key: (next.current += 1), vars, failed: false, known: new Set(latest.current.map((m) => m.id)) }; setItems((l) => [...l, item]); run(item); };
  const retry = (item) => { const again = { ...item, failed: false, known: new Set(latest.current.map((m) => m.id)) }; patch(item.key, again); run(again); };
  // The live update can bring the stored copy before our own request returns: don't show both.
  const shown = items.filter((x) => x.failed || !messages.some((m) => m.mine && (x.vars.photo ? m.photoId === x.vars.photo.id : m.body === x.vars.body && !x.known.has(m.id))));
  return { items: shown, push, retry, drop };
}
const watchOnline = (f) => onlineManager.subscribe(f);
const useOnline = () => useSyncExternalStore(watchOnline, () => onlineManager.isOnline(), () => true); // offline, a send waits and goes by itself
export function Outbox({ box }) {
  const { t } = useLocale(); const online = useOnline(); if (!box.items.length) return null;
  return (
    <View style={styles.outbox}>
      {box.items.map((x) => (
        <View key={x.key} style={styles.outItem}>
          <View style={[styles.bubble, !x.failed && styles.sending]}>{x.vars.photo ? <Image source={{ uri: x.vars.photo.uri }} style={styles.outPhoto} accessibilityLabel={t('chat.aPhoto')} /> : <AppText variant="body" color={colors.onAccent}>{x.vars.body}</AppText>}</View>
          {x.failed ? (
            <View style={styles.failed} accessibilityLiveRegion="polite">
              <AppText variant="caption" color={colors.danger}>{t('dm.notSent')}</AppText>
              <Pressable {...keepFocus} onPress={() => box.retry(x)} accessibilityRole="button" style={styles.act}><AppText variant="label" color={colors.accent2}>{t('dm.retry')}</AppText></Pressable>
              <Pressable {...keepFocus} onPress={() => box.drop(x.key)} accessibilityRole="button" style={styles.act}><AppText variant="label" color={colors.textLo}>{t('dm.discard')}</AppText></Pressable>
            </View>
          ) : <AppText variant="caption" color={colors.textMute}>{t(online ? 'dm.sending' : 'dm.waitingNet')}</AppText>}
        </View>
      ))}
    </View>
  );
}
// Bottom gap: the phone's home indicator, but not while the keyboard covers it (index.html).
export const composerData = WEB ? { dataSet: { composer: '1' } } : {};

const styles = StyleSheet.create({
  input: { flex: 1, minWidth: 0, minHeight: 44, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, lineHeight: 22, fontFamily: fonts.body, color: colors.textHi },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }, off: { opacity: 0.45 },
  belowWrap: { height: 0, alignItems: 'center', zIndex: 5 }, below: { position: 'absolute', bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: space.base, borderRadius: 20, backgroundColor: colors.accent },
  outbox: { gap: space.sm, paddingTop: space.sm }, outItem: { alignItems: 'flex-end', gap: 2 },
  bubble: { maxWidth: '80%', borderRadius: radius.lg, borderBottomEndRadius: radius.sm, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: colors.accent }, sending: { opacity: 0.6 }, outPhoto: { width: 160, height: 160, borderRadius: radius.md },
  failed: { flexDirection: 'row', alignItems: 'center', gap: space.xs }, act: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
});
