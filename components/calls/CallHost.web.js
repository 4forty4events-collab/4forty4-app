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
import { stageOf } from '../../lib/calls/stage';
import { timing } from '../../lib/calls/timing';
import { connectRoom, GIVE_UP } from '../../lib/calls/connect';
import { View } from 'react-native';
import { CallView, IncomingCall, CallNotice, BAR } from './CallView';

// Runs calls for the whole app, so moving between screens never drops one.
// What it says about a call comes from stageOf: "connected" means sound from someone else is
// arriving, not that I got in. The server decides who may be in a call and whether it is still on.
const FAILED_KEEPS = 60_000; // a call that didn't connect waits this long for "Try again"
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
  const [phase, setPhase] = useState(null);   // mic | joining | in | failed
  const [heard, setHeard] = useState(false);  // sound from someone else is arriving
  const [liveAt, setLiveAt] = useState(null); // since when, the first time
  const [shaky, setShaky] = useState(false);  // my connection is being repaired
  const [notice, setNotice] = useState(null);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [small, setSmall] = useState(false);  // shrunk to a bar at the top
  const [version, setVersion] = useState(0);  // bumps when the room changes
  const room = useRef(null); const current = useRef(null); const attempt = useRef(null); const token = useRef(null); const removed = useRef(0);
  token.current = session?.access_token ?? null;
  const say = useCallback((text) => { setNotice(text); }, []);
  useEffect(() => { if (!notice) return undefined; const id = setTimeout(() => setNotice(null), 7000); return () => clearTimeout(id); }, [notice]);

  // The call library is large and the first contact with the call server slow: both are fetched
  // when a conversation with call buttons opens or someone rings. No microphone, no joining.
  const lib = useRef(null); const warmed = useRef(0); const url = available?.url;
  const library = useCallback(() => { lib.current ??= import('livekit-client').catch((e) => { lib.current = null; throw e; }); return lib.current; }, []);
  const prepare = useCallback((now) => {
    if (!now && navigator.connection?.saveData) return;
    library().then((lk) => { if (url && Date.now() - warmed.current > 60_000) { warmed.current = Date.now(); new lk.Room().prepareConnection(url); } }).catch(() => {});
  }, [library, url]);

  // My microphone, camera and place in the room, let go of.
  const release = useCallback(() => {
    const r = room.current; room.current = null; const a = attempt.current;
    a?.tracks?.forEach((x) => x.stop());
    if (r) { r.localParticipant.trackPublications.forEach((p) => p.track?.stop()); r.removeAllListeners(); r.disconnect(true).catch(() => {}); }
    setHeard(false); setShaky(false);
  }, []);
  const report = useCallback((outcome, at) => { const a = attempt.current; if (!a || a.reported) return; a.reported = true; repo.logTiming(timing(a.m, outcome, at, navigator.userAgent)); }, []);
  const stepOf = (a) => (a.m.library == null ? 'library' : a.m.mic == null ? 'microphone' : a.m.token == null ? 'token' : a.m.livekit == null ? 'livekit' : 'audio');

  // `reason`: words to show. Always turns camera and microphone off, whatever went wrong.
  const teardown = useCallback((reason) => {
    const id = current.current; release(); current.current = null;
    if (attempt.current) { attempt.current.dead = true; clearTimeout(attempt.current.idle); attempt.current = null; }
    setCall(null); setPhase(null); setLiveAt(null); setSmall(false); if (reason) say(reason);
    qc.invalidateQueries({ queryKey: ['callHistory'] });
    return id;
  }, [qc, say, release]);

  // It didn't connect: say so and offer another go. The call itself stays, for a minute.
  const fail = useCallback((a) => {
    if (a.dead || attempt.current !== a) return;
    report('failed', stepOf(a)); a.run += 1; release(); setPhase('failed');
    clearTimeout(a.idle); a.idle = setTimeout(() => { if (attempt.current === a) hangUpRef.current(); }, FAILED_KEEPS);
  }, [release, report]);

  const hangUpRef = useRef(null);
  const hangUp = useCallback(async () => {
    const a = attempt.current; if (a && !a.reported && a.waiting) report('left', stepOf(a));
    const id = teardown(); if (!id) return;
    setDismissed((d) => new Set(d).add(id));
    await repo.leaveCall(id).catch(() => {}); repo.syncRoom(id); refreshLive.current?.();
  }, [teardown, report]);
  hangUpRef.current = hangUp;

  // One question at a time, and one more if something changed meanwhile: a call starting sends
  // several events at once, and on a slow phone their requests hold up the call itself.
  const asking = useRef(null);
  const refreshLive = useRef(null);
  refreshLive.current = async () => {
    if (asking.current) { asking.current = 'again'; return; }
    asking.current = 'once'; await look.current(); const again = asking.current === 'again'; asking.current = null;
    if (again) refreshLive.current();
  };
  const look = useRef(null);
  look.current = async () => {
    if (!meId || !available) { setLive([]); return; }
    try {
      const calls = await repo.fetchLive(meId); setLive(calls);
      const id = current.current; if (!id) return;
      const mine = calls.find((c) => c.id === id) ?? await repo.fetchCall(id, meId);
      if (current.current !== id) return;
      if (!mine || mine.status === 'ended') {
        if (attempt.current?.failed()) { attempt.current.over = true; return; } // "Try again" then calls anew
        teardown(t(`call.${ENDED[mine?.endReason] ?? 'ended'}`)); repo.syncRoom(id); return;
      }
      // Taken off the outing or group: out of the call now, not at the next check-in.
      if (mine.myState === 'removed') { teardown(t('call.removed')); repo.syncRoom(id); return; }
      const out = mine.people.filter((p) => p.state === 'removed').length;
      if (out > removed.current) repo.syncRoom(id); // someone else was: clear them from the room
      removed.current = out;
      setCall(mine);
    } catch { /* offline: the next event or poll retries */ }
  };

  useEffect(() => {
    if (!meId) { setAvailable(false); return undefined; }
    let on = true; repo.callsAvailable().then((v) => on && setAvailable(v)); return () => { on = false; };
  }, [meId]);
  useEffect(() => { if (!meId) teardown(); }, [meId, teardown]); // signed out

  // Fetched quietly once the page has settled, so answering doesn't wait for it on a slow phone.
  useEffect(() => { if (!available) return undefined; const id = setTimeout(prepare, 6000); return () => clearTimeout(id); }, [available, prepare]);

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
    const off = () => { if (room.current) setShaky(true); };
    const back = () => { if (room.current?.state === 'connected') setShaky(false); beat(); };
    window.addEventListener('offline', off); window.addEventListener('online', back);
    // Rang out: ask the server to end it on time.
    const out = call.status === 'ringing' && call.ringUntil ? setTimeout(beat, Math.max(0, Date.parse(call.ringUntil) - Date.now()) + 1200) : null;
    return () => { clearInterval(iv); clearTimeout(out); window.removeEventListener('pagehide', bye); window.removeEventListener('offline', off); window.removeEventListener('online', back); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, teardown, t]);

  // One go at getting in. `a` is this call for me; `run` makes an older go give up quietly.
  const go = useCallback(async (a) => {
    const run = (a.run += 1); const mine = () => !a.dead && attempt.current === a && a.run === run;
    const { kind, target, video } = a; a.reported = false; a.m = { role: a.answering ? 'answer' : 'start', kind, video, retries: a.retries }; a.waiting = false; a.tracks = [];
    setPhase('mic'); setHeard(false); setShaky(false);
    let note = null; let t0 = performance.now(); const step = (k) => { a.m[k] = performance.now() - t0; t0 = performance.now(); };
    const leave = (id) => { if (id) { repo.leaveCall(id).catch(() => {}); repo.syncRoom(id); } };
    const stop = (tracks) => tracks?.forEach((x) => x.stop());
    // Asks to start or join, once more if nothing comes back. If I hung up meanwhile, I leave.
    const ask = async () => {
      const body = a.id && !a.over ? { action: 'join', callId: a.id, camera: video } : { action: 'start', kind, target, video };
      const once = () => { const p = repo.enterCall(body); p.then((r) => { if (a.dead) leave(r.callId); }, (e) => { if (a.dead) leave(e.callId); }); return p; };
      let late; const slow = new Promise((ok) => { late = setTimeout(() => ok(null), 8000); });
      const first = once();
      try { const r = await Promise.race([first, slow]); if (r) return r; a.m.retries = (a.retries += 1); return await Promise.race([first.catch(() => new Promise(() => {})), once()]); } catch (e) {
        if (e.callId) { a.id = e.callId; current.current = e.callId; }
        if (e.i18nKey || !mine()) throw e;
        a.m.retries = (a.retries += 1); return await repo.enterCall(a.id ? { action: 'join', callId: a.id, camera: video } : body);
      } finally { clearTimeout(late); }
    };
    let tracks = [];
    try {
      // Answering with the microphone already allowed: say so to the server at once, the other
      // person is waiting. Calling: the microphone first, so nobody's phone rings for a call that
      // can't be made.
      const both = a.answering && !!(await navigator.permissions?.query({ name: 'microphone' }).then((x) => x.state === 'granted', () => false));
      const early = both ? ask() : null; early?.catch(() => {});
      const lk = await Promise.race([library(), new Promise((_, no) => { setTimeout(() => no(new Error('connect')), GIVE_UP); })]); step('library'); if (!mine()) return;
      // Between two people a clear picture; with more, smaller ones, so it runs on a phone's data.
      const size = kind === 'direct' ? lk.VideoPresets.h540 : lk.VideoPresets.h360;
      const open = async () => {
        try { return await lk.createLocalTracks({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { resolution: size.resolution, facingMode: 'user' } : false }); } catch (e) {
          if (!video) throw e;
          note = t('call.noCamera'); return lk.createLocalTracks({ audio: true, video: false }); // no camera, or refused: carry on with sound
        }
      };
      try { tracks = await open(); } catch (e) {
        early?.then((r) => leave(r.callId), () => {}); if (mine()) teardown(t(`call.${deviceError(e)}`)); return;
      }
      if (!mine()) { stop(tracks); return; } // hung up while the browser was asking
      a.tracks = tracks; step('mic'); setPhase('joining'); const until = Date.now() + GIVE_UP;
      const pass = await (early ?? ask());
      if (!mine()) { stop(tracks); return; }
      const fresh = a.id !== pass.callId; a.id = pass.callId; a.over = undefined; current.current = pass.callId; step('token');
      if (pass.quiet) setTimeout(() => say(t('join.quiet')), 1500);
      setCall((c) => (fresh || !c.id ? { ...c, id: pass.callId, mine: !a.answering && !pass.existing, status: a.answering || pass.existing || pass.quiet ? 'active' : 'ringing', people: c.people ?? [] } : c));
      refreshLive.current();
      const bump = () => setVersion((v) => v + 1); const E = lk.RoomEvent;
      const r = await connectRoom({ lk, url: pass.url, token: pass.token, slow: a.m.token > 2500, until, alive: mine, onRetry: () => { a.m.retries = (a.retries += 1); },
        make: () => new lk.Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: false, videoCaptureDefaults: { resolution: size.resolution, facingMode: 'user' }, publishDefaults: { videoEncoding: size.encoding } }) });
      if (!mine()) { stop(tracks); r.disconnect(true).catch(() => {}); return; }
      room.current = r; step('livekit'); a.inAt = performance.now();
      [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackSubscribed, E.TrackUnsubscribed, E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished, E.ActiveSpeakersChanged, E.ConnectionQualityChanged, E.AudioPlaybackStatusChanged, E.MediaDevicesChanged, E.ParticipantPermissionsChanged].forEach((ev) => r.on(ev, bump));
      r.on(E.Reconnecting, () => setShaky(true)).on(E.SignalReconnecting, () => setShaky(true)).on(E.Reconnected, () => { setShaky(false); refreshLive.current(); })
        .on(E.Disconnected, () => {
          if (room.current !== r) return;
          // Removed by the server, or the connection couldn't be saved. Ask which.
          repo.fetchCall(a.id, meId).catch(() => null).then((c) => { if (!mine()) return; if (c?.status === 'ended') teardown(t(`call.${ENDED[c.endReason] ?? 'ended'}`)); else if (c?.myState === 'removed') teardown(t('call.removed')); else fail(a); });
        });
      setPhase('in');
      if (video && !tracks.some((x) => x.kind === 'video')) repo.setCamera(a.id, false).catch(() => {}); // asked for a camera that didn't start
      await Promise.all(tracks.map((x) => { if (x.kind === 'video' && !mayFilm(r.localParticipant)) { x.stop(); note = t('call.camerasFull'); return null; } return r.localParticipant.publishTrack(x); }));
      if (mine()) { bump(); if (note) say(note); }
    } catch (e) {
      stop(tracks); if (!mine()) return;
      if (e?.i18nKey) { const id = e.callId ?? a.id; teardown(errorText(e, t)); leave(id); } else fail(a);
    }
  }, [library, meId, say, t, teardown, fail]);

  const enter = useCallback((req, shown) => {
    if (attempt.current) return;
    const a = { ...req, run: 0, retries: 0, dead: false, over: undefined, failed: () => phaseRef.current === 'failed' }; attempt.current = a;
    removed.current = 0; setNotice(null); setLiveAt(null); setCall(shown); go(a);
  }, [go]);
  const start = useCallback((kind, target, { video = false, title } = {}) => {
    enter({ kind, target, video, id: null, answering: false }, { id: null, kind, title, video, mine: true, people: [], otherId: kind === 'direct' ? target : null, groupId: kind === 'group' ? target : null, tripId: kind === 'outing' ? target : null });
  }, [enter]);
  const again = useCallback(() => { const a = attempt.current; if (!a || !a.failed()) return; clearTimeout(a.idle); a.retries += 1; go(a); }, [go]);
  const phaseRef = useRef(null); phaseRef.current = phase;

  // Is sound from someone else arriving? Asked of the browser's own counters. Someone who has
  // muted themselves counts: they're here, and silence is what they chose.
  useEffect(() => {
    if (phase !== 'in') return undefined;
    let on = true; let id; const seen = new Map();
    const listen = async () => {
      const r = room.current; let ok = false; const now = Date.now();
      for (const p of r?.remoteParticipants.values() ?? []) {
        const pub = p.getTrackPublication('microphone'); if (!pub || p.connectionQuality === 'lost') continue;
        const bytes = (await pub.track?.getReceiverStats?.().catch(() => null))?.bytesReceived ?? 0;
        const w = seen.get(p.sid) ?? { bytes: 0, at: 0, since: now, fixes: 0 };
        // A microphone is briefly "muted" while it is being set up: believe it only once it lasts.
        if (pub.isMuted) { w.muted ??= now; w.since = now; seen.set(p.sid, w); if (w.at || now - w.muted > 1500) ok = true; continue; }
        w.muted = null;
        if (bytes !== w.bytes) { w.at = bytes ? now : 0; w.bytes = bytes; w.since = now; }
        if (w.at && now - w.at < 4000) ok = true;
        else if (now - w.since > (attempt.current?.m.token > 1000 ? 9000 : 4000) && w.fixes < 2) { w.fixes += 1; w.since = now; pub.setSubscribed(false); setTimeout(() => pub.setSubscribed(true), 150); } // there but silent: ask for their sound afresh
        seen.set(p.sid, w);
      }
      if (!on) return; setHeard(ok); id = setTimeout(listen, ok ? 1000 : 200);
    };
    listen(); return () => { on = false; clearTimeout(id); };
  }, [phase]);

  const others = room.current?.remoteParticipants.size ?? 0; const joined = (call?.people ?? []).filter((p) => p.state === 'joined' && p.id !== meId).length;
  const stage = call ? stageOf({ phase, answering: attempt.current?.answering, kind: call.kind, mine: call.mine, status: call.status, joined, others, heard, ever: !!liveAt, shaky }) : null;
  // Waiting for a connection, not for a person: from here 20 seconds is the limit. A call that
  // was going gets longer: a tunnel or a lift is often under a minute.
  const pending = phase !== 'mic' && stage === 'connecting'; const mending = stage === 'reconnecting'; const connected = stage === 'live';
  useEffect(() => {
    const a = attempt.current; if (!pending || !a) return undefined;
    a.waiting = true; a.pendingAt = performance.now(); const id = setTimeout(() => fail(a), GIVE_UP); return () => { a.waiting = false; clearTimeout(id); };
  }, [pending, fail]);
  useEffect(() => { const a = attempt.current; if (!mending || !a) return undefined; const id = setTimeout(() => fail(a), 60_000); return () => clearTimeout(id); }, [mending, fail]);
  useEffect(() => {
    const a = attempt.current; if (!connected || !a) return;
    if (!liveAt) setLiveAt(Date.now());
    if (!a.reported) { a.m.audio = Math.max(0, performance.now() - Math.max(a.inAt ?? 0, a.pendingAt ?? 0)); report('connected', 'done'); repo.markConnected(a.id); }
  }, [connected, liveAt, report]);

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
    prepare(true);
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
    enter({ kind: c.kind, target: c.kind === 'direct' ? c.otherId : c.kind === 'group' ? c.groupId : c.tripId, video, id: c.id, answering: true }, c);
  };
  const decline = () => { const c = incoming; if (!c) return; setDismissed((d) => new Set(d).add(c.id)); repo.declineCall(c.id).catch(() => {}); };

  const value = useMemo(() => ({ available, call, live, start, prepare }), [available, call, live, start, prepare]);
  return (
    <CallContext.Provider value={value}>
      {/* The bar gets its own strip: it must not sit on a conversation's back button. */}
      <View style={{ flex: 1, minHeight: 0, paddingTop: call && small ? BAR : 0 }}>{children}</View>
      {call ? <CallView call={call} videoAllowed={!!available?.video} stage={stage} liveAt={liveAt} onAgain={again} room={room.current} version={version} meId={meId} onHangUp={hangUp} onCamera={camera} onSmall={setSmall} say={say} /> : null}
      {incoming ? <IncomingCall call={incoming} inCall={!!call} onAnswer={answer} onDecline={decline} /> : null}
      {notice ? <CallNotice text={notice} onClose={() => setNotice(null)} /> : null}
    </CallContext.Provider>
  );
}
