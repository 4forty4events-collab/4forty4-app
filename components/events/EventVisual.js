// The picture of an event, in the order of what is true: its own poster or photo; else a real,
// credited photo of the town or landscape it takes place in, said to be the place; else its own drawn
// poster. A drawing never pretends to be a photo of the event.
import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import Svg, { Circle, Path, Rect, G } from 'react-native-svg';
import { AppText, colors } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { eventLook } from '../../lib/events/identity';
import { sceneFor } from '../../lib/events/scenes';
import { eventTown } from '../../lib/events/status';
import { useLocale } from '../../providers/LocaleProvider';
import { CoverImage } from '../ui/CoverImage';

const sceneUri = (s, size = 'm') => `${Platform.OS === 'web' ? '' : 'https://purday.app'}/scenes/${s.id}${size === 's' ? '-s' : ''}.webp`;
const rnd = (seed) => { let s = seed || 1; return () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }; };
const DRAW = {
  trip: ({ ink, accent, r }) => { const x = 25 + r() * 70; return <><Circle cx={x} cy={24} r={9 + r() * 5} fill={accent} /><Path d={`M0 ${46 + r() * 6} Q30 ${30 + r() * 10} 62 48 T120 ${40 + r() * 8} V80 H0Z`} fill={ink} opacity={0.55} /><Path d={`M0 62 Q36 ${44 + r() * 8} 74 60 T120 58 V80 H0Z`} fill={ink} /></>; },
  race: ({ ink, accent, r }) => { const k = Math.floor(r() * 6); return Array.from({ length: 7 }, (_, i) => <Path key={i} d={`M${-20 + i * 20} 84 L${26 + i * 20} -4`} stroke={i === k ? ink : accent} strokeWidth={i === k ? 9 : 2} opacity={i === k ? 1 : 0.6} />); },
  book: ({ ink, accent, r }) => { let x = 6; const o = []; while (x < 114) { const w = 5 + r() * 9; const h = 34 + r() * 34; o.push(<Rect key={x} x={x} y={80 - h} width={w} height={h} fill={r() > 0.5 ? ink : accent} opacity={0.6 + r() * 0.4} />); x += w + 2; } return o; },
  craft: ({ ink, accent, r }) => { const s = 20; const o = []; const f = r() > 0.5; for (let y = 0; y < 5; y += 1) for (let x = 0; x < 7; x += 1) o.push(<G key={`${x}${y}`} transform={`translate(${x * s},${y * s})`}><Rect x={-6} y={-6} width={12} height={12} fill={(x + y) % 2 === +f ? ink : accent} /><Rect x={-6} y={-6} width={12} height={12} transform="rotate(45)" fill={(x + y) % 2 === +f ? ink : accent} /><Circle r={3} fill="rgba(0,0,0,0.35)" /></G>); return o; },
  kids: ({ ink, accent, r }) => Array.from({ length: 13 }, (_, i) => { const x = r() * 120; const y = r() * 80; const s = 5 + r() * 10; const c = i % 2 ? ink : accent; return i % 3 === 0 ? <Circle key={i} cx={x} cy={y} r={s} fill={c} /> : i % 3 === 1 ? <Path key={i} d={`M${x} ${y - s} l${s} ${s * 1.7} h${-2 * s}Z`} fill={c} /> : <Rect key={i} x={x} y={y} width={s * 1.4} height={s * 1.4} fill={c} transform={`rotate(${r() * 60},${x},${y})`} />; }),
  theatre: ({ ink, accent, r }) => { const g = 34 + r() * 18; return <>{Array.from({ length: 6 }, (_, i) => <Path key={i} d={`M${i * 9} 0 h9 C${i * 9 + 9} 40 ${i * 5 + 4} 60 ${i * 4 - 2} 80 h-9 C${i * 5 - 5} 60 ${i * 9} 40 ${i * 9} 0Z`} fill={i % 2 ? ink : accent} opacity={i % 2 ? 1 : 0.7} />)}{Array.from({ length: 6 }, (_, i) => <Path key={`r${i}`} d={`M${120 - i * 9} 0 h-9 C${111 - i * 9} 40 ${116 - i * 5} 60 ${122 - i * 4} 80 h9 C${125 - i * 5} 60 ${120 - i * 9} 40 ${120 - i * 9} 0Z`} fill={i % 2 ? ink : accent} opacity={i % 2 ? 1 : 0.7} />)}<Circle cx={60} cy={82} r={g / 2} fill={accent} opacity={0.35} /></>; },
  expo: ({ ink, accent, r }) => { const a = 26 + r() * 22; return <><Rect x={10} y={14} width={a} height={46} stroke={ink} strokeWidth={3} fill={accent} fillOpacity={0.5} /><Rect x={18 + a} y={22} width={24} height={30} stroke={accent} strokeWidth={3} fill={ink} /><Rect x={50 + a} y={10} width={60 - a + 4} height={52} stroke={ink} strokeWidth={3} fill="none" /><Rect x={0} y={72} width={120} height={8} fill={accent} opacity={0.35} /></>; },
  music: ({ ink, accent, r }) => Array.from({ length: 24 }, (_, i) => { const h = 8 + Math.abs(Math.sin(i * 0.55 + r() * 0.9)) * 52; return <Rect key={i} x={i * 5 + 1} y={40 - h / 2} width={3} height={h} rx={1.5} fill={i % 5 === 0 ? accent : ink} />; }),
  cinema: ({ ink, accent, r }) => { const y = 18 + r() * 8; return <><Path d={`M12 ${y + 22} L120 ${y - 12} V${y + 60}Z`} fill={accent} opacity={0.35} /><Circle cx={18} cy={y + 22} r={11} fill={ink} />{Array.from({ length: 11 }, (_, i) => <Rect key={i} x={i * 12} y={72} width={7} height={5} fill={ink} />)}</>; },
  festival: ({ ink, accent, r }) => [0, 1, 2].map((l) => Array.from({ length: 9 }, (_, i) => { const x = i * 14 + (l % 2) * 7 - 4; const y = 10 + l * 24 + Math.sin(i / 2.6 + l + r() * 0.2) * 5; return <Path key={`${l}${i}`} d={`M${x} ${y} h11 l-5.5 14Z`} fill={(i + l) % 2 ? ink : accent} />; })),
  date: ({ ink, accent, r }) => { const x = 20 + r() * 40; return <><Rect x={x} y={-10} width={36} height={100} fill={ink} transform="rotate(18,60,40)" /><Rect x={x + 44} y={-10} width={8} height={100} fill={accent} transform="rotate(18,60,40)" /></>; },
};
export function EventPoster({ event, style }) {
  const k = eventLook(event); return <View style={[style, { backgroundColor: k.ground, overflow: 'hidden' }]} aria-hidden><Svg width="100%" height="100%" viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice">{DRAW[k.kind]({ ink: k.ink, accent: k.accent, r: rnd(k.seed) })}</Svg></View>;
}
export const visualOf = (event, turn) => (event.imageUrl ? { own: true } : { scene: sceneFor(event, turn) });

// size: 's' a thumbnail (no words on it), 'm' a card, 'l' the lead. `turn` lets a list with several
// events in one town show a different photo of it each time.
export function EventVisual({ event, size = 'm', style, turn }) {
  const { t } = useLocale(); const { own, scene } = visualOf(event, turn); const look = eventLook(event);
  if (own) return <CoverImage uri={event.imageUrl} variant={size === 'l' ? 'hero' : 'card'} style={style} fallbackColor={CATEGORY_COLORS[event.category] ?? CATEGORY_COLORS.other} />;
  if (!scene) return <EventPoster event={event} style={style} />;
  const town = eventTown(event);
  return (
    <View style={[style, { overflow: 'hidden' }]}>
      <CoverImage uri={sceneUri(scene, size === 's' ? 's' : size)} style={StyleSheet.absoluteFill} fallbackColor={look.ground} />
      {size === 's' ? null : <View style={styles.credit}><AppText variant="caption" color="#FFFFFF" numberOfLines={1}>{t('ev.placePhoto', { place: town === 'Algiers' ? t('pp.cityDZ') : town, a: scene.author, l: scene.licence })}</AppText></View>}
      <View style={[styles.band, { backgroundColor: look.ink }]} />
    </View>
  );
}
const styles = StyleSheet.create({
  credit: { position: 'absolute', end: 0, bottom: 5, maxWidth: '100%', backgroundColor: 'rgba(16,28,22,0.72)', paddingHorizontal: 8, paddingVertical: 3 }, band: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 5, backgroundColor: colors.mark },
});
