import React, { useEffect, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppText, colors, radius, space, TAP, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { errorText } from '../../lib/i18n/errors';
import { keepFocus } from '../../lib/web/keyboard';
import { preparePhoto } from '../../lib/chat/photos';
import { canEditNow, usePhotoUrl } from '../../lib/chat/extras';
import { useMyTrips } from '../../lib/coordination/hooks';
import { useOutingCard } from '../../lib/coordination/joining';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { Spinner } from '../ui/Spinner';

// What a quoted message says in one line, whatever it carried.
export const gist = (m, t) => (m?.voiceId ? t('chat.aVoice') : m?.photoId ? t('chat.aPhoto') : m?.body ?? '…');

// The message being answered, inside the bubble that answers it. `m` is null when it was unsent
// or is older than what is loaded: then it says so.
export function Quote({ m, name, mine }) {
  const { t } = useLocale();
  return (
    <View style={[styles.quote, mine && styles.quoteMine]}>
      {m && name ? <AppText variant="caption" color={mine ? colors.onAccent : colors.accent2} numberOfLines={1}>{name}</AppText> : null}
      <AppText variant="meta" color={mine ? colors.onAccent : colors.textLo} numberOfLines={2}>{m ? gist(m, t) : t('chat.quoteGone')}</AppText>
    </View>
  );
}
export function Edited({ m, mine }) {
  const { t } = useLocale();
  return m.editedAt ? <AppText variant="caption" color={mine ? tint(colors.onAccent, 0.75) : colors.textMute} style={styles.edited}>{t('chat.edited')}</AppText> : null;
}

// Under a message that was pressed. Correcting is offered only while it is still allowed.
export function MessageActions({ m, mine, onReply, onEdit, onUnsend }) {
  const { t } = useLocale();
  const act = (label, icon, onPress, color = colors.textHi) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }) => [styles.act, (pressed || hovered) && styles.actOn]}>
      <Icon name={icon} size={16} color={color} /><AppText variant="label" color={color}>{label}</AppText>
    </Pressable>
  );
  return (
    <View style={[styles.acts, mine && styles.actsMine]}>
      {onReply ? act(t('out.reply'), 'comment', onReply) : null}
      {mine && onEdit && canEditNow(m) ? act(t('chat.edit'), 'edit', onEdit) : null}
      {mine && onUnsend ? act(t('dm.unsend'), 'trash', onUnsend, colors.danger) : null}
    </View>
  );
}

// Cards, photos and recordings use the press for themselves, so their actions get a button of their own.
export function MoreButton({ onPress }) {
  const { t } = useLocale();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('chat.options')} style={TAP}><Icon name="more" size={18} color={colors.textLo} /></Pressable>;
}
export const hasCard = (m) => !!(m.photoId || m.tripId || m.venueId || m.eventId || m.voiceId);

// Above the box: what is being answered, corrected or about to be sent.
export function ComposerNote({ reply, replyName, edit, photo, onCancel }) {
  const { t } = useLocale(); if (!reply && !edit && !photo) return null;
  return (
    <View style={styles.note}>
      {photo ? <Image source={{ uri: photo.uri }} style={styles.noteImg} accessibilityLabel={t('chat.photoReady')} /> : <Icon name={edit ? 'edit' : 'comment'} size={16} color={colors.accent2} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="label" color={colors.accent2} numberOfLines={1}>{photo ? t('chat.photoReady') : edit ? t('chat.editing') : t('chat.replyTo', { name: replyName ?? t('dm.someone') })}</AppText>
        <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{photo ? t('chat.photoPrivate') : gist(edit ?? reply, t)}</AppText>
      </View>
      <Pressable {...keepFocus} style={TAP} onPress={onCancel} accessibilityRole="button" accessibilityLabel={t('common.cancel')}><Icon name="close" size={18} color={colors.textLo} /></Pressable>
    </View>
  );
}

// Photo bubbles keep their real shape from the first moment, so nothing jumps when they arrive.
const fit = (w, h) => { const k = Math.min(240 / w, 300 / h, 1); return { width: Math.max(96, Math.round(w * k)), height: Math.max(72, Math.round(h * k)) }; };
export function PhotoBubble({ id, meta, name }) {
  const { t } = useLocale(); const [big, setBig] = useState(false); const win = useWindowDimensions();
  const { data: url, isError, refetch } = usePhotoUrl(id); const box = fit(meta?.width ?? 4, meta?.height ?? 3);
  if (isError) return <Pressable onPress={() => refetch()} accessibilityRole="button" style={[styles.photo, styles.photoOff, box]}><AppText variant="meta" color={colors.textLo}>{t('chat.photoRetry')}</AppText></Pressable>;
  return (
    <>
      <Pressable disabled={!url} onPress={() => setBig(true)} accessibilityRole="button" accessibilityLabel={t('chat.photoFrom', { name: name ?? t('dm.someone') })} style={[styles.photo, box]}>
        {url ? <Image source={{ uri: url }} style={box} resizeMode="cover" accessible={false} /> : <Spinner size="small" color={colors.accent} />}
      </Pressable>
      {big ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setBig(false)}>
          <Pressable style={styles.big} onPress={() => setBig(false)} accessibilityRole="button" accessibilityLabel={t('travel.close')}>
            <Image source={{ uri: url }} style={{ width: win.width, height: win.height * 0.86 }} resizeMode="contain" accessibilityLabel={t('chat.photoFrom', { name: name ?? t('dm.someone') })} />
            <View style={styles.bigX}><Icon name="close" size={24} color="#fff" /></View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

// An outing someone sent. The details are read live, so a changed date or a closed outing is never
// shown as it was; someone who may no longer see it gets no details.
export function OutingBubble({ m, meId, navigation }) {
  const { t, language } = useLocale();
  const { data: c, isLoading } = useOutingCard({ tripId: m.tripToken ? null : m.tripId, token: m.tripToken, userId: meId });
  const { data: mine } = useMyTrips(c?.state === 'member' ? meId : null); const own = mine?.find((x) => x.id === m.tripId);
  if (isLoading) return <View style={[styles.outing, { alignItems: 'center' }]}><Spinner size="small" color={colors.accent} /></View>;
  const title = c?.title; const date = c?.startDate ?? own?.startDate; const last = c?.endDate ?? own?.endDate; const live = !!title && ['open', 'member', 'full'].includes(c.state);
  const day = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'short' });
  const go = () => (c.state === 'member' || !m.tripToken ? navigation.navigate('TripWorkspace', { tripId: m.tripId ?? c.id }) : navigation.navigate('Join', { token: m.tripToken }));
  const facts = [date ? (last && last !== date ? `${day(date)} – ${day(last)}` : day(date)) : null, c?.people ? t(c.people === 1 ? 'chat.going1' : 'chat.goingN', { n: c.people }) : null, c?.stops ? t(c.stops === 1 ? 'out.stops1' : 'out.stopsN', { n: c.stops }) : null].filter(Boolean).join(' · ');
  return (
    <Pressable disabled={!live} onPress={go} accessibilityRole="link" accessibilityLabel={title ? t('dm.openShared', { title }) : undefined} style={({ pressed, hovered }) => [styles.outing, live && (pressed || hovered) && styles.outingOn]}>
      {c?.cover ? <CoverImage uri={c.cover} style={styles.outingImg} /> : null}
      <View style={styles.outingHead}><Icon name="route" size={16} color={colors.accent2} /><AppText variant="caption" color={colors.textLo}>{t('chat.anOuting')}</AppText></View>
      <AppText variant="bodySemi" color={colors.textHi} numberOfLines={2}>{title ?? t('chat.outingGone')}</AppText>
      {facts ? <AppText variant="meta" color={colors.textLo}>{facts}</AppText> : null}
      {live ? <AppText variant="label" color={colors.accent2} style={{ marginTop: 4 }}>{t(c.state === 'member' ? 'chat.outingOpen' : c.state === 'full' ? 'join.fullT' : 'chat.outingSee')}</AppText>
        : title ? <AppText variant="meta" color={colors.textLo}>{t(c.state === 'cancelled' ? 'join.cancelledT' : c.state === 'expired' ? 'join.expiredT' : 'join.overT')}</AppText> : null}
    </Pressable>
  );
}

// "+" beside the box. Photo and outing are only offered when they can really be sent.
export function PlusButton({ meId, canPhoto, canOuting, onPhoto, onOuting, onError }) {
  const { t } = useLocale(); const [menu, setMenu] = useState(false); const [pick, setPick] = useState(false); const [busy, setBusy] = useState(false);
  if (!canPhoto && !canOuting) return null;
  const photo = async () => {
    setMenu(false);
    if (Platform.OS !== 'web') { const p = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!p.granted) { Alert.alert(t('pp.permTitle'), t('pp.permBody')); return; } }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false }); if (res.canceled) return;
    setBusy(true); try { onPhoto(await preparePhoto(res.assets[0])); } catch (e) { onError(errorText(e, t)); } finally { setBusy(false); }
  };
  const press = () => { if (canPhoto && !canOuting) photo(); else if (canOuting && !canPhoto) setPick(true); else setMenu(true); };
  const row = (icon, label, sub, onPress) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.actOn]}>
      <Icon name={icon} size={22} color={colors.accent2} /><View style={{ flex: 1 }}><AppText variant="bodySemi">{label}</AppText><AppText variant="meta" color={colors.textLo}>{sub}</AppText></View>
    </Pressable>
  );
  return (
    <>
      <Pressable {...keepFocus} onPress={press} disabled={busy} accessibilityRole="button" accessibilityLabel={t(canPhoto && canOuting ? 'chat.add' : canPhoto ? 'chat.sendPhoto' : 'chat.sendOuting')} style={styles.plus}>
        {busy ? <Spinner size="small" color={colors.accent} /> : <Icon name={canPhoto && !canOuting ? 'image' : 'plus'} size={22} color={colors.textHi} />}
      </Pressable>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={t('chat.add')} avoidKeyboard={false}>
        {row('image', t('chat.sendPhoto'), t('chat.photoPrivate'), photo)}
        {row('route', t('chat.sendOuting'), t('chat.sendOutingSub'), () => { setMenu(false); setPick(true); })}
      </Sheet>
      {pick ? <OutingPicker meId={meId} onClose={() => setPick(false)} onPick={(x) => { setPick(false); onOuting(x); }} /> : null}
    </>
  );
}
function OutingPicker({ meId, onClose, onPick }) {
  const { t, language } = useLocale(); const { data: trips = [], isLoading } = useMyTrips(meId); const today = new Date().toLocaleDateString('en-CA');
  const ahead = trips.filter((x) => !['completed', 'cancelled'].includes(x.status) && (x.status === 'live' || !(x.endDate ?? x.startDate) || (x.endDate ?? x.startDate) >= today));
  const mine = ahead.filter((x) => x.isPublic || ['owner', 'editor'].includes(x.myRole));
  return (
    <Sheet visible onClose={onClose} title={t('chat.sendOuting')} avoidKeyboard={false}>
      {isLoading ? <Spinner color={colors.accent} /> : (
        <ScrollView style={{ maxHeight: 420 }}>
          {mine.map((x) => (
            <Pressable key={x.id} onPress={() => onPick(x)} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.actOn]}>
              <Icon name="route" size={20} color={colors.accent2} />
              <View style={{ flex: 1 }}><AppText variant="bodySemi" numberOfLines={1}>{x.title}</AppText>
                <AppText variant="meta" color={colors.textLo}>{[x.startDate ? new Date(`${x.startDate}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'long' }) : null, t(x.isPublic ? 'chat.outPublic' : 'chat.outPrivate')].filter(Boolean).join(' · ')}</AppText></View>
            </Pressable>
          ))}
          {!mine.length ? <AppText variant="body" color={colors.textLo}>{t('chat.noOutings')}</AppText> : null}
          {ahead.length > mine.length ? <AppText variant="meta" color={colors.textLo} style={{ marginTop: space.md }}>{t('chat.outOwners')}</AppText> : null}
        </ScrollView>
      )}
    </Sheet>
  );
}

// Second line of the header: who is typing, or that they are here now. Nothing when neither is known.
export function Presence({ typing = [], online, names, children = null }) {
  const { t } = useLocale();
  if (typing.length) return <AppText variant="caption" color={colors.accent2} numberOfLines={1}>{!names ? t('chat.typing') : typing.length === 1 ? t('chat.typingX', { name: names.get(typing[0]) ?? t('dm.someone') }) : t('chat.typingN', { n: typing.length })}</AppText>;
  if (online) return <View style={styles.online}><View style={styles.dot} /><AppText variant="caption" color={colors.textLo}>{t('chat.online')}</AppText></View>;
  return children;
}
// Asked once, in a conversation both have written in. Until answered, nobody sees either.
export function OnlineAsk({ onAnswer }) {
  const { t } = useLocale();
  return (
    <View style={styles.ask}>
      <AppText variant="meta" color={colors.textLo} style={{ flex: 1, minWidth: 180 }}>{t('chat.onlineAsk')}</AppText>
      <Pressable onPress={() => onAnswer(true)} accessibilityRole="button" style={styles.act}><AppText variant="label" color={colors.accent2}>{t('chat.yes')}</AppText></Pressable>
      <Pressable onPress={() => onAnswer(false)} accessibilityRole="button" style={styles.act}><AppText variant="label" color={colors.textLo}>{t('chat.no')}</AppText></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  quote: { borderStartWidth: 3, borderStartColor: colors.accent2, paddingStart: 8, paddingVertical: 2, marginBottom: 6 }, quoteMine: { borderStartColor: colors.onAccent },
  edited: { marginTop: 2 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }, actsMine: { justifyContent: 'flex-end' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md }, actOn: { backgroundColor: colors.bgElevated },
  note: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingStart: space.base, paddingEnd: space.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bgElevated },
  noteImg: { width: 44, height: 44, borderRadius: radius.sm },
  photo: { borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgBase }, photoOff: { borderWidth: 1, borderColor: colors.line, padding: space.sm },
  big: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.92)' }, bigX: { position: 'absolute', top: 20, end: 20, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  outing: { width: 240, maxWidth: '100%', padding: 12, gap: 2, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line }, outingOn: { borderColor: colors.accent },
  outingImg: { height: 110, borderRadius: radius.sm, marginBottom: 8, alignSelf: 'stretch' }, outingHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  plus: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md },
  online: { flexDirection: 'row', alignItems: 'center', gap: 5 }, dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success ?? colors.accent2 },
  ask: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginHorizontal: space.base, marginTop: space.sm, paddingStart: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
});
