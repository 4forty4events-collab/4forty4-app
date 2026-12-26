import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../ui/Icon';
import { Avatar } from '../social/PostCard';
import { AppText, colors, radius, space, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { duration, grid } from '../../lib/calls/format';
import { errorText } from '../../lib/i18n/errors';
import * as repo from '../../lib/calls/callsRepository';

// The call on screen. Colours are the fixed "on photo" set: faces sit on forest in both schemes.
export const BAR = 64; // height of the strip a shrunk call takes
const INK = '#10231A'; const PANEL = '#1B3327';
const reachable = (r) => r && (r.state === 'connected' || r.state === 'reconnecting' || r.state === 'signalReconnecting');

// A media element bound to a LiveKit track.
function Media({ track, kind, mirror, sink, contain }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (!track || !el) return undefined; track.attach(el); return () => { track.detach(el); }; }, [track]);
  useEffect(() => { if (kind === 'audio' && sink && ref.current?.setSinkId) ref.current.setSinkId(sink).catch(() => {}); }, [kind, sink]);
  if (kind === 'audio') return React.createElement('audio', { ref, autoPlay: true });
  return React.createElement('video', { ref, autoPlay: true, playsInline: true, muted: true, 'data-call-video': '1', style: { position: 'absolute', width: '100%', height: '100%', objectFit: contain ? 'contain' : 'cover', transform: mirror ? 'scaleX(-1)' : undefined } });
}

const CtlButton = ({ icon, label, onPress, active = true, danger, large, caption, pressed }) => (
  <View style={styles.ctl}>
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} aria-pressed={pressed}
      style={[styles.btn, large && styles.btnLarge, !active && styles.btnOff, danger && styles.btnEnd]}>
      <Icon name={icon} size={large ? 26 : 22} color={!active ? INK : '#fff'} />
    </Pressable>
    {caption ? <AppText variant="caption" color={colors.onPhotoLo} numberOfLines={1}>{caption}</AppText> : null}
  </View>
);

function Tile({ p, me, name, avatarUrl, speaking, t, style }) {
  const cam = p.getTrackPublication('camera'); const mic = p.getTrackPublication('microphone');
  const showVideo = cam?.track && !cam.isMuted; const weak = p.connectionQuality === 'poor' || p.connectionQuality === 'lost';
  const facing = cam?.track?.mediaStreamTrack?.getSettings?.().facingMode;
  return (
    <View style={[styles.tile, speaking && styles.tileOn, style]} aria-label={name}>
      {showVideo ? <Media track={cam.track} kind="video" mirror={me && facing !== 'environment'} /> : <Avatar url={avatarUrl} name={name} size={88} />}
      <View style={styles.tag}>
        {!mic || mic.isMuted ? <View role="img" aria-label={t('call.isMuted')}><Icon name="micOff" size={14} color="#fff" /></View> : null}
        <AppText variant="caption" color="#fff" numberOfLines={1}>{me ? t('call.you') : name}</AppText>
        {weak ? <View style={styles.weak}><AppText variant="caption" color="#fff">{t('call.weak')}</AppText></View> : null}
      </View>
    </View>
  );
}

export function CallView({ videoAllowed, call, stage, liveAt, onAgain, room, meId, onHangUp, onCamera, onSmall, say }) {
  const { t } = useLocale();
  const { width, height } = useWindowDimensions(); const insets = useSafeAreaInsets();
  const [small, shrink] = useState(false); const setSmall = (v) => { shrink(v); onSmall(v); }; const [camBusy, setCamBusy] = useState(false); const [people, setPeople] = useState(false); const [sound, setSound] = useState(false);
  const [outs, setOuts] = useState([]); const [ins, setIns] = useState([]); const [cams, setCams] = useState(0); const [sink, setSink] = useState('default'); const [input, setInput] = useState(null);
  const [now, setNow] = useState(Date.now()); const [host, setHost] = useState(false); const [arming, setArming] = useState(false);
  const [box, setBox] = useState({ w: width, h: height - 220 });
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { if (call.id && call.kind !== 'direct') repo.canEndCall(call.id).then(setHost, () => {}); }, [call.id, call.kind]);
  const connected = reachable(room);
  useEffect(() => {
    if (!connected) return undefined;
    const read = async () => { const d = await navigator.mediaDevices.enumerateDevices().catch(() => []); setOuts(d.filter((x) => x.kind === 'audiooutput')); setIns(d.filter((x) => x.kind === 'audioinput')); setCams(d.filter((x) => x.kind === 'videoinput').length); };
    read(); navigator.mediaDevices.addEventListener?.('devicechange', read); return () => navigator.mediaDevices.removeEventListener?.('devicechange', read);
  }, [connected]);

  const local = connected ? room.localParticipant : null; const remotes = connected ? [...room.remoteParticipants.values()] : [];
  const micOn = !!local?.isMicrophoneEnabled; const camOn = !!local?.isCameraEnabled;
  const info = (id) => call.people.find((p) => p.id === id);
  const nameOf = (p) => info(p.identity)?.name || p.name || t('call.someone');
  const isVideo = call.video || camOn || remotes.some((p) => p.isCameraEnabled);
  const waiting = call.people.filter((p) => p.state === 'invited' && p.id !== meId);
  const status = stage === 'live' ? duration((now - (liveAt ?? now)) / 1000) : stage === 'failed' ? t(liveAt ? 'call.lostT' : 'call.failedT') : t(`call.${stage ?? 'connecting'}`);

  const device = async (fn) => { try { await fn(); } catch (e) { say(t(e?.name === 'NotAllowedError' ? 'call.denied' : e?.name === 'NotFoundError' ? 'call.noDevice' : 'call.device')); } };
  const toggleCam = async () => {
    if (camBusy) return; setCamBusy(true);
    try { await onCamera(!camOn); } catch (e) { say({ NotAllowedError: t('call.camDenied'), NotFoundError: t('call.camNone'), NotReadableError: t('call.busy') }[e?.name] ?? errorText(e, t)); }
    setCamBusy(false);
  };
  const flip = () => device(async () => {
    const track = local.getTrackPublication('camera')?.videoTrack; if (!track) return;
    const back = track.mediaStreamTrack.getSettings().facingMode === 'environment';
    if (cams > 1 && !/Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) { // computers name cameras; phones have front and back
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); const i = list.findIndex((d) => d.deviceId === track.mediaStreamTrack.getSettings().deviceId);
      await room.switchActiveDevice('videoinput', list[(i + 1) % list.length].deviceId);
    } else await track.restartTrack({ facingMode: back ? 'user' : 'environment' });
  });
  const audio = remotes.map((p) => { const a = p.getTrackPublication('microphone')?.track; return a ? <Media key={p.identity} track={a} kind="audio" sink={sink} /> : null; });

  if (small) {
    return (
      <>
        {audio}
        <View style={[styles.bar, { top: insets.top + space.sm }]} accessibilityRole="toolbar" accessibilityLabel={t('call.ongoing')}>
          <Pressable onPress={() => setSmall(false)} accessibilityRole="button" accessibilityLabel={t('call.expand')} style={styles.barMain}>
            <Icon name={isVideo ? 'video' : 'phone'} size={18} color="#fff" />
            <AppText variant="label" color="#fff" numberOfLines={1} style={styles.shrink}>{call.title ?? t('call.call')}</AppText>
            <AppText variant="meta" color={colors.onPhotoLo}>{status}</AppText>
          </Pressable>
          <Pressable onPress={() => device(() => local?.setMicrophoneEnabled(!micOn))} accessibilityRole="button" accessibilityLabel={t(micOn ? 'call.mute' : 'call.unmute')} style={styles.barBtn}><Icon name={micOn ? 'mic' : 'micOff'} size={18} color="#fff" /></Pressable>
          <Pressable onPress={onHangUp} accessibilityRole="button" accessibilityLabel={t('call.hangUp')} style={[styles.barBtn, styles.btnEnd]}><Icon name="hangup" size={18} color="#fff" /></Pressable>
        </View>
      </>
    );
  }

  if (stage === 'failed') {
    return (
      <View style={styles.full} role="alertdialog" aria-label={t(liveAt ? 'call.lostT' : 'call.failedT')}>
        <View style={[styles.wait, styles.fail]}>
          <Avatar url={call.avatarUrl} name={call.title ?? ''} size={96} />
          <AppText variant="heading" color="#fff" style={styles.mid}>{t(liveAt ? 'call.lostT' : 'call.failedT')}</AppText>
          <AppText variant="body" color={colors.onPhotoLo} style={styles.mid}>{t('call.failedB')}</AppText>
          <View style={styles.failBtns}>
            <Pressable onPress={onHangUp} accessibilityRole="button" style={[styles.wide, styles.quiet]}><AppText variant="label" color="#fff">{t('call.goBack')}</AppText></Pressable>
            <Pressable onPress={onAgain} accessibilityRole="button" style={[styles.wide, styles.accept]}><AppText variant="label" color={colors.onMark}>{t('voice.retry')}</AppText></Pressable>
          </View>
        </View>
      </View>
    );
  }

  const pip = call.kind === 'direct' && remotes.length === 1 && camOn;           // me in a corner
  const tiles = connected ? [...remotes, ...(pip ? [] : [local])] : [];
  const g = grid(Math.max(1, tiles.length), box.w, box.h); const gap = space.sm;
  const tw = (box.w - gap * (g.cols - 1)) / g.cols; const th = (box.h - gap * (g.rows - 1)) / g.rows;
  return (
    <View style={styles.full} role="dialog" aria-modal aria-label={t('call.with', { name: call.title ?? '' })}>
      {audio}
      <View style={[styles.head, { paddingTop: insets.top + space.md }]}>
        <Pressable onPress={() => setSmall(true)} accessibilityRole="button" accessibilityLabel={t('call.minimise')} style={styles.headBtn}><Icon name="chevronDown" size={24} color="#fff" /></Pressable>
        <View style={styles.headText}>
          <AppText variant="heading" color="#fff" numberOfLines={1}>{call.title ?? t('call.call')}</AppText>
          <View style={styles.kind}>
            <Icon name={isVideo ? 'video' : 'phone'} size={14} color={colors.onPhotoLo} />
            <AppText variant="meta" color={colors.onPhotoLo}>{t(isVideo ? 'call.video' : 'call.audio')}  ·</AppText>
            <AppText variant="meta" color={stage === 'reconnecting' ? '#FFD28A' : colors.onPhotoLo} aria-live={stage === 'live' ? 'off' : 'polite'}>{status}</AppText>
          </View>
        </View>
        {call.kind !== 'direct' ? (
          <Pressable onPress={() => { setPeople(!people); setSound(false); }} accessibilityRole="button" accessibilityLabel={t('call.people')} aria-expanded={people} style={styles.headBtn}><Icon name="people" size={22} color="#fff" /></Pressable>
        ) : <View style={styles.headBtn} />}
      </View>

      <View style={styles.stage} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {tiles.length && !(stage === 'ringing' && call.kind === 'direct' && !camOn) ? (
          <View style={[styles.grid, { gap }]}>
            {tiles.map((p) => <Tile key={p.identity} p={p} me={p === local} name={nameOf(p)} avatarUrl={info(p.identity)?.avatarUrl} speaking={p.isSpeaking} t={t} style={{ width: tw, height: th }} />)}
          </View>
        ) : <View style={styles.wait}><Avatar url={call.avatarUrl} name={call.title ?? ''} size={128} /></View>}
        {pip ? <Tile p={local} me name="" t={t} style={styles.pip} /> : null}
        {room && !room.canPlaybackAudio && connected && remotes.length ? (
          <Pressable onPress={() => room.startAudio()} accessibilityRole="button" style={styles.unblock}><Icon name="speaker" size={18} color={INK} /><AppText variant="label" color={INK}>{t('call.tapForSound')}</AppText></Pressable>
        ) : null}
      </View>

      {people ? (
        <View style={styles.panel}>
          <ScrollView style={{ maxHeight: 260 }}>
            {[...call.people].sort((a, b) => (a.state === 'joined' ? 0 : 1) - (b.state === 'joined' ? 0 : 1)).map((p) => (
              <View key={p.id} style={styles.person}>
                <Avatar url={p.avatarUrl} name={p.name} size={32} />
                <AppText variant="bodySemi" color="#fff" numberOfLines={1} style={styles.shrink}>{p.id === meId ? t('call.you') : p.name ?? t('call.someone')}</AppText>
                <AppText variant="meta" color={colors.onPhotoLo}>{t(`call.st_${p.state}`)}</AppText>
              </View>
            ))}
          </ScrollView>
          {host ? (
            <Pressable onPress={() => { if (!arming) { setArming(true); setTimeout(() => setArming(false), 4000); } else repo.endCall(call.id).catch((e) => say(e.message)); }} accessibilityRole="button" style={styles.endAll}>
              <AppText variant="label" color="#FFB4AB">{t(arming ? 'call.endAllSure' : 'call.endAll')}</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {sound ? (
        <View style={styles.panel}>
          {[['call.speakerTitle', outs, sink, (d) => setSink(d)], ['call.micTitle', ins, input ?? local?.getTrackPublication('microphone')?.track?.mediaStreamTrack.getSettings().deviceId, (d) => device(async () => { await room.switchActiveDevice('audioinput', d); setInput(d); })]].map(([title, list, cur, pick]) => (list.length ? (
            <View key={title} role="radiogroup" aria-label={t(title)}>
              <AppText variant="caption" color={colors.onPhotoLo} style={styles.panelTitle}>{t(title)}</AppText>
              {list.map((d) => (
                <Pressable key={d.deviceId} onPress={() => pick(d.deviceId)} role="radio" aria-checked={cur === d.deviceId} style={styles.person}>
                  <AppText variant="body" color="#fff" numberOfLines={1} style={styles.shrink}>{d.label || t('call.device1')}</AppText>
                  {cur === d.deviceId ? <Icon name="check" size={18} color={colors.mark} /> : null}
                </Pressable>
              ))}
            </View>
          ) : null))}
        </View>
      ) : null}

      <View style={[styles.controls, { paddingBottom: insets.bottom + space.lg }]}>
        <CtlButton icon={micOn || !local ? 'mic' : 'micOff'} active={micOn || !local} pressed={!micOn} label={t(micOn || !local ? 'call.mute' : 'call.unmute')} onPress={() => device(() => local?.setMicrophoneEnabled(!micOn))} />
        {videoAllowed ? <CtlButton icon={camOn || (!local && call.video) ? 'video' : 'videoOff'} active={camOn || !local} pressed={camOn} label={t(camOn ? 'call.camOff' : 'call.camOn')} onPress={toggleCam} /> : null}
        {camOn && (cams > 1 || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) ? <CtlButton icon="switchCamera" label={t('call.flip')} onPress={flip} /> : null}
        <CtlButton icon="speaker" label={t('call.sound')} onPress={() => { setSound(!sound); setPeople(false); }} />
        <CtlButton icon="hangup" danger label={t(stage === 'ringing' ? 'call.cancel' : 'call.hangUp')} onPress={onHangUp} />
      </View>
      {call.kind !== 'direct' && waiting.length && stage !== 'starting' ? <AppText variant="caption" color={colors.onPhotoLo} style={styles.waiting} numberOfLines={1}>{t('call.waitingFor', { names: waiting.map((p) => p.name).filter(Boolean).slice(0, 3).join(', ') })}</AppText> : null}
    </View>
  );
}

export function IncomingCall({ call, inCall, onAnswer, onDecline }) {
  const { t } = useLocale(); const insets = useSafeAreaInsets(); const { width } = useWindowDimensions();
  const answer = useRef(null);
  useEffect(() => { answer.current?.focus?.(); }, []);
  const group = call.kind !== 'direct';
  return (
    <View style={[styles.incoming, { top: insets.top + space.md }, width < 520 && styles.incomingNarrow]} role="alertdialog" aria-label={t('call.incomingFrom', { name: call.starter.name ?? '' })}>
      <View style={styles.incTop}>
        <Avatar url={call.starter.avatarUrl} name={call.starter.name ?? ''} size={52} />
        <View style={styles.shrink}>
          <AppText variant="heading" color="#fff" numberOfLines={1}>{call.starter.name ?? t('call.someone')}</AppText>
          <AppText variant="meta" color={colors.onPhotoLo} numberOfLines={2}>{group ? t(call.video ? 'call.incVideoIn' : 'call.incAudioIn', { name: call.title ?? '' }) : t(call.video ? 'call.incVideo' : 'call.incAudio')}</AppText>
          {inCall ? <AppText variant="meta" color="#FFD28A">{t('call.willEnd')}</AppText> : null}
        </View>
      </View>
      <View style={styles.incBtns}>
        <Pressable onPress={onDecline} accessibilityRole="button" style={[styles.wide, styles.btnEnd]}><Icon name="hangup" size={18} color="#fff" /><AppText variant="label" color="#fff">{t('call.decline')}</AppText></Pressable>
        {call.video ? <Pressable onPress={() => onAnswer(false)} accessibilityRole="button" accessibilityLabel={t('call.answerAudio')} style={[styles.wide, styles.quiet]}><Icon name="phone" size={18} color="#fff" /><AppText variant="label" color="#fff">{t('call.audioOnly')}</AppText></Pressable> : null}
        <Pressable ref={answer} onPress={() => onAnswer(call.video)} accessibilityRole="button" style={[styles.wide, styles.accept]}><Icon name={call.video ? 'video' : 'phone'} size={18} color={colors.onMark} /><AppText variant="label" color={colors.onMark}>{t('call.accept')}</AppText></Pressable>
      </View>
    </View>
  );
}

export function CallNotice({ text, onClose }) {
  const { t } = useLocale(); const insets = useSafeAreaInsets();
  return (
    <View style={[styles.notice, { top: insets.top + space.md }]} role="status">
      <AppText variant="bodySemi" color="#fff" style={styles.shrink}>{text}</AppText>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('mom.close')} style={styles.barBtn}><Icon name="close" size={18} color="#fff" /></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 900, backgroundColor: INK },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingBottom: space.md },
  headBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, headText: { flex: 1, alignItems: 'center', minWidth: 0 },
  stage: { flex: 1, marginHorizontal: space.md, minHeight: 0 }, grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center' },
  tile: { backgroundColor: PANEL, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' }, tileOn: { borderColor: colors.mark },
  tag: { position: 'absolute', start: 8, bottom: 8, maxWidth: '90%', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  weak: { borderStartWidth: 1, borderStartColor: 'rgba(255,255,255,0.4)', paddingStart: 6 },
  pip: { position: 'absolute', end: 12, bottom: 12, width: 112, height: 150, borderColor: INK },
  fail: { gap: space.md, padding: space.xl }, mid: { textAlign: 'center', maxWidth: 420 }, failBtns: { flexDirection: 'row', gap: space.md, width: '100%', maxWidth: 380, marginTop: space.md },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center' }, waiting: { position: 'absolute', bottom: 4, left: 0, right: 0, textAlign: 'center' },
  unblock: { position: 'absolute', alignSelf: 'center', top: 16, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: space.base, minHeight: 44 },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: space.md, paddingTop: space.lg }, ctl: { alignItems: 'center', gap: 4 },
  btn: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }, btnLarge: { width: 64, height: 64, borderRadius: 32 }, btnOff: { backgroundColor: '#fff' }, btnEnd: { backgroundColor: colors.live },
  panel: { alignSelf: 'center', width: '92%', maxWidth: 420, backgroundColor: PANEL, borderRadius: radius.md, padding: space.md, marginTop: space.sm }, panelTitle: { marginTop: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }, shrink: { flex: 1, minWidth: 0 }, endAll: { minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)', marginTop: space.sm },
  bar: { position: 'fixed', alignSelf: 'center', left: space.md, right: space.md, maxWidth: 460, marginHorizontal: 'auto', zIndex: 900, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: INK, borderRadius: 26, padding: 5, paddingStart: space.base },
  barMain: { flex: 1, minWidth: 0, minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: space.sm }, barBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  incoming: { position: 'fixed', right: space.lg, width: 400, zIndex: 950, backgroundColor: INK, borderRadius: radius.lg ?? 16, padding: space.base, gap: space.base, boxShadow: '0 12px 40px rgba(0,0,0,0.35)' }, incomingNarrow: { left: space.md, right: space.md, width: 'auto' },
  incTop: { flexDirection: 'row', gap: space.md, alignItems: 'center' }, incBtns: { flexDirection: 'row', gap: space.sm },
  wide: { flex: 1, minHeight: 48, borderRadius: 24, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }, quiet: { backgroundColor: 'rgba(255,255,255,0.16)' }, accept: { backgroundColor: colors.mark },
  notice: { position: 'fixed', left: space.md, right: space.md, maxWidth: 460, marginHorizontal: 'auto', zIndex: 960, flexDirection: 'row', alignItems: 'center', backgroundColor: INK, borderRadius: radius.md, paddingStart: space.base, paddingVertical: 6 },
});
