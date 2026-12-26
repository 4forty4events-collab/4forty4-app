import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { uniqueTopic } from '../../lib/realtime/topic';
import { useSession } from '../../providers/SessionProvider';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { CallContext } from '../../lib/calls/CallContext';
import * as repo from '../../lib/calls/callsRepository';
import { ring } from '../../lib/calls/ring';
import { View } from 'react-native';
import { CallView, IncomingCall, CallNotice, BAR } from './CallView';

// Runs calls for the whole app, so moving between screens never drops one.
//   stage: starting | ringing | connecting | live | reconnecting
// The server decides who may be in a call and whether it is still on; this reflects it.
const deviceError = (e) => ({ NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'noDevice', OverconstrainedError: 'noDevice', NotReadableError: 'busy' }[e?.name] ?? 'device');
const CAMERA = 1; // LiveKit's TrackSource
const mayFilm = (lp) => { const s = lp.permissions?.canPublishSources ?? []; return !!lp.permissions?.canPublish && (!s.length || s.includes(CAMERA)); };
const ENDED = { declined: 'declined', unanswered: 'noAnswerN', max_duration: 'tooLong', switched_off: 'off', outing_over: 'outingOver', hung_up: 'ended', empty: 'ended', cancelled: 'ended', stale: 'ended' };

export function CallHost({ children }) {
  const { session } = useSession();
  const { t } = useLocale();
  const qc = useQueryClient();
  const meId = session?.user?.id ?? null;
  const [available, setAvailable] = useState(false);
  const [live, setLive] = useState([]);       // calls I'm asked to that are on now
  const [call, setCall] = useState(null);     // the one I'm in
  const [stage, setStage] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [small, setSmall] = useState(false);  // shrunk to a bar at the top
  const [version, setVersion] = useState(0);  // bumps when the room changes
  const room = useRef(null); const current = useRef(null); const busy = useRef(false); const token = useRef(null); const removed = useRef(0);
  token.current = session?.access_token ?? null;
  const say = useCallback((text) => { setNotice(text); }, []);
  useEffect(() => { if (!notice) return undefined; const id = setTimeout(() => setNotice(null), 7000); return () => clearTimeout(id); }, [notice]);

  // `reason`: words to show. Always turns camera and microphone off, whatever went wrong.
  const teardown = useCallback((reason) => {
    const r = room.current; room.current = null; const id = current.current; current.current = null; busy.current = false;
    if (r) { r.localParticipant.trackPublications.forEach((p) => p.track?.stop()); r.removeAllListeners(); r.disconnect(true).catch(() => {}); }
    setCall(null); setStage(null); setSmall(false); if (reason) say(reason);
    qc.invalidateQueries({ queryKey: ['callHistory'] });
    return id;
  }, [qc, say]);

  const hangUp = useCallback(async () => {
    const id = teardown(); if (!id) return;
    setDismissed((d) => new Set(d).add(id));
    await repo.leaveCall(id).catch(() => {}); repo.syncRoom(id); refreshLive.current?.();
  }, [teardown]);

  const refreshLive = useRef(null);
  refreshLive.current = async () => {
    if (!meId || !available) { setLive([]); return; }
    try {
      const calls = await repo.fetchLive(meId); setLive(calls);
      const id = current.current; if (!id) return;
      const mine = calls.find((c) => c.id === id) ?? await repo.fetchCall(id, meId);
      if (current.current !== id) return;
      if (!mine || mine.status === 'ended') { teardown(t(`call.${ENDED[mine?.endReason] ?? 'ended'}`)); repo.syncRoom(id); return; }
      // Taken off the outing or group: out of the call now, not at the next check-in.
      if (mine.myState === 'removed') { teardown(t('call.removed')); repo.syncRoom(id); return; }
      const out = mine.people.filter((p) => p.state === 'removed').length;
      if (out > removed.current) repo.syncRoom(id); // someone else was: clear them from the room
      removed.current = out;
      setCall(mine);
      if (mine.status === 'active') setStage((s) => (s === 'ringing' ? 'live' : s));
    } catch { /* offline: the next event or poll retries */ }
  };

  useEffect(() => {
    if (!meId) { setAvailable(false); return undefined; }
    let on = true; repo.callsAvailable().then((v) => on && setAvailable(v)); return () => { on = false; };
  }, [meId]);
  useEffect(() => { if (!meId) teardown(); }, [meId, teardown]); // signed out

  // Being asked, people joining and leaving, the end: all as row changes RLS lets me see.
  useEffect(() => {
    if (!meId || !available) return undefined;
    const go = () => refreshLive.current();
    go();
    const ch = supabase.channel(uniqueTopic(`calls:${meId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_participants' }, go)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls' }, go).subscribe();
    const poll = setInterval(go, 20_000);
    const seen = () => { if (document.visibilityState === 'visible') go(); };
    document.addEventListener('visibilitychange', seen);
    return () => { supabase.removeChannel(ch); clearInterval(poll); document.removeEventListener('visibilitychange', seen); };
  }, [meId, available]);

  // Report in every 15 s; the answer says whether I may stay and whether the room needs clearing.
  const callId = call?.id ?? null;
  useEffect(() => {
    if (!callId) return undefined;
    const beat = async () => {
      try {
        const filming = room.current?.localParticipant.isCameraEnabled;
        const r = await repo.heartbeat(callId);
        if (current.current !== callId) return;
        // The month's video allowance ran out: the camera goes off and the call goes on.
        if (filming && r.camera === false && room.current?.localParticipant.isCameraEnabled) { room.current.localParticipant.setCameraEnabled(false); say(t('call.videoLimit')); }
        if (r.evict) repo.syncRoom(callId);
        if (r.status === 'ended') refreshLive.current(); else if (!r.allowed) { teardown(t('call.removed')); }
      } catch { /* offline: LiveKit shows reconnecting */ }
    };
    const iv = setInterval(beat, 15_000);
    const bye = () => { if (token.current) repo.leaveOnClose(callId, token.current); };
    window.addEventListener('pagehide', bye);
    // The device knows it is offline long before the connection times out.
    const off = () => setStage((s) => (s === 'live' ? 'reconnecting' : s));
    const back = () => { setStage((s) => (s === 'reconnecting' && room.current?.state === 'connected' ? 'live' : s)); beat(); };
    window.addEventListener('offline', off); window.addEventListener('online', back);
    // Rang out: ask the server to end it on time.
    const out = call.status === 'ringing' ? setTimeout(beat, Math.max(0, Date.parse(call.ringUntil) - Date.now()) + 1200) : null;
    return () => { clearInterval(iv); clearTimeout(out); window.removeEventListener('pagehide', bye); window.removeEventListener('offline', off); window.removeEventListener('online', back); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, teardown, t]);

  const enter = useCallback(async ({ open, video, title, kind }) => {
    if (busy.current) return; busy.current = true;
    removed.current = 0; setNotice(null); setCall({ id: null, kind, title, video, people: [] }); setStage('starting');
    let tracks = []; let id = null; let note = null;
    const drop = (msg) => { tracks.forEach((x) => x.stop()); teardown(msg); };
    try {
      // The camera and microphone first: nobody's phone rings for a call that can't be made.
      const lk = await import('livekit-client');
      // Between two people a clear picture; with more, smaller ones, so it runs on a phone's data.
      const size = kind === 'direct' ? lk.VideoPresets.h540 : lk.VideoPresets.h360;
      try { tracks = await lk.createLocalTracks({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { resolution: size.resolution, facingMode: 'user' } : false }); } catch (e) {
        if (!video) { drop(t(`call.${deviceError(e)}`)); return; }
        // No camera, or it was refused: carry on with sound and say so.
        try { tracks = await lk.createLocalTracks({ audio: true, video: false }); note = t('call.noCamera'); } catch (e2) { drop(t(`call.${deviceError(e2)}`)); return; }
      }
      if (!busy.current) { tracks.forEach((x) => x.stop()); return; } // hung up while the browser was asking
      id = await open(); current.current = id;
      const [auth, info] = await Promise.all([repo.callToken(id), repo.fetchCall(id, meId)]);
      if (current.current !== id) { tracks.forEach((x) => x.stop()); repo.leaveCall(id).catch(() => {}); return; }
      setCall(info); setStage('connecting');
      const r = new lk.Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: false, videoCaptureDefaults: { resolution: size.resolution, facingMode: 'user' }, publishDefaults: { videoEncoding: size.encoding } }); room.current = r;
      const bump = () => setVersion((v) => v + 1);
      const E = lk.RoomEvent;
      [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackSubscribed, E.TrackUnsubscribed, E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished, E.ActiveSpeakersChanged, E.ConnectionQualityChanged, E.AudioPlaybackStatusChanged, E.MediaDevicesChanged, E.ParticipantPermissionsChanged].forEach((ev) => r.on(ev, bump));
      const waiting = info.status === 'ringing' && info.mine;
      r.on(E.Reconnecting, () => setStage('reconnecting')).on(E.SignalReconnecting, () => setStage('reconnecting'))
        .on(E.Reconnected, () => { setStage('live'); refreshLive.current(); })
        .on(E.Disconnected, () => {
          if (room.current !== r) return;
          // Removed by the server, or the connection couldn't be saved. Ask which.
          repo.fetchCall(id, meId).catch(() => null).then((c) => { if (current.current !== id) return; teardown(t(c?.status === 'ended' ? `call.${ENDED[c.endReason] ?? 'ended'}` : c?.myState === 'removed' ? 'call.removed' : 'call.lost')); repo.leaveCall(id).catch(() => {}); });
        });
      await r.connect(auth.url, auth.token);
      const filming = tracks.some((x) => x.kind === 'video');
      if (video && !filming) repo.setCamera(id, false).catch(() => {}); // asked for a camera that didn't start
      for (const x of tracks) {
        if (x.kind === 'video' && !mayFilm(r.localParticipant)) { x.stop(); note = t('call.camerasFull'); continue; }
        await r.localParticipant.publishTrack(x);
      }
      if (current.current !== id) return;
      setStage(waiting && r.remoteParticipants.size === 0 ? 'ringing' : 'live'); if (note) say(note); refreshLive.current();
    } catch (e) {
      drop(errorText(e, t)); if (id) { repo.leaveCall(id).catch(() => {}); repo.syncRoom(id); }
    }
  }, [meId, say, t, teardown]);

  const start = useCallback((kind, target, { video = false, title } = {}) => {
    if (current.current) return;
    enter({ video, title, kind, open: async () => { const r = await repo.startCall(kind, target, video); if (r.existing) await repo.joinCall(r.callId, video); else if (r.quiet) setTimeout(() => say(t('join.quiet')), 1500); return r.callId; } });
  }, [enter, say, t]);

  // My camera, during a call. The server says yes first; the room learns of it through sync.
  const camera = useCallback(async (on) => {
    const r = room.current; const id = current.current; if (!r || !id) return;
    const lp = r.localParticipant;
    if (!on) { await lp.setCameraEnabled(false); repo.setCamera(id, false).catch(() => {}); return; }
    await repo.setCamera(id, true);
    try {
      if (!mayFilm(lp)) { await repo.syncRoom(id); for (let i = 0; i < 50 && !mayFilm(lp); i += 1) await new Promise((ok) => { setTimeout(ok, 100); }); }
      if (!mayFilm(lp)) throw Object.assign(new Error('camera'), { i18nKey: 'call.connect' });
      await lp.setCameraEnabled(true);
    } catch (e) { repo.setCamera(id, false).catch(() => {}); throw e; }
  }, []);

  const incoming = live.find((c) => c.myState === 'invited' && !c.mine && c.status !== 'ended' && Date.parse(c.ringUntil) > Date.now() - 2000 && !dismissed.has(c.id) && c.id !== call?.id) ?? null;
  const incomingId = incoming?.id ?? null;
  useEffect(() => {
    if (!incomingId) return undefined;
    // A call already going on: show it, don't ring over the conversation.
    const stopRing = current.current ? () => {} : ring('in', { title: t('call.incomingFrom', { name: incoming.starter.name ?? '' }) });
    const id = setTimeout(() => setDismissed((d) => new Set(d).add(incomingId)), Math.max(1000, Date.parse(incoming.ringUntil) - Date.now()));
    return () => { stopRing(); clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingId]);
  useEffect(() => (stage === 'ringing' ? ring('out') : undefined), [stage]);

  const answer = async (video) => {
    const c = incoming; if (!c) return;
    setDismissed((d) => new Set(d).add(c.id));
    if (current.current) await hangUp();
    enter({ video, title: c.title, kind: c.kind, open: async () => { await repo.joinCall(c.id, video); return c.id; } });
  };
  const decline = () => { const c = incoming; if (!c) return; setDismissed((d) => new Set(d).add(c.id)); repo.declineCall(c.id).catch(() => {}); };

  const value = useMemo(() => ({ available, call, live, start }), [available, call, live, start]);
  return (
    <CallContext.Provider value={value}>
      {/* The bar gets its own strip: it must not sit on a conversation's back button. */}
      <View style={{ flex: 1, minHeight: 0, paddingTop: call && small ? BAR : 0 }}>{children}</View>
      {call ? <CallView call={call} videoAllowed={!!available?.video} stage={stage} room={room.current} version={version} meId={meId} onHangUp={hangUp} onCamera={camera} onSmall={setSmall} say={say} /> : null}
      {incoming ? <IncomingCall call={incoming} inCall={!!call} onAnswer={answer} onDecline={decline} /> : null}
      {notice ? <CallNotice text={notice} onClose={() => setNotice(null)} /> : null}
    </CallContext.Provider>
  );
}
