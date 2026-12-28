// Typing and online. Nothing here is stored: both are messages on a private realtime channel, and
// the database decides who may join it (chat_topic_ok, migration 20261229110000).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { useHiddenUserIds } from '../safety/hooks';

export const dmTopic = (a, b) => (a && b ? `chat:dm:${[a, b].sort().join(':')}` : null);
const EMPTY = [];

// One channel per topic however many screens want it; it closes two seconds after the last one
// leaves, so moving between screens doesn't close and reopen it.
const open = new Map();
function join(topic, key, hear) {
  let c = open.get(topic);
  if (!c) {
    c = { ears: new Set(), ready: false, state: {} };
    const tell = (e) => c.ears.forEach((f) => f(e));
    c.ch = supabase.channel(topic, { config: { private: true, broadcast: { self: false }, presence: { key: key ?? '' } } });
    c.ch.on('broadcast', { event: 'typing' }, ({ payload }) => tell({ typing: payload }));
    if (topic.startsWith('online:')) c.ch.on('presence', { event: 'sync' }, () => { c.state = c.ch.presenceState(); tell({ people: c.state }); });
    c.ch.subscribe((s) => { c.ready = s === 'SUBSCRIBED'; if (c.ready) tell({ ready: true }); });
    open.set(topic, c);
  }
  clearTimeout(c.bye); c.ears.add(hear);
  const leave = () => { c.ears.delete(hear); if (!c.ears.size) c.bye = setTimeout(() => { open.delete(topic); supabase.removeChannel(c.ch); }, 2000); };
  return [c, leave];
}
// Asked first, so a channel that would be refused is never knocked on again and again.
const useMay = (topic, enabled) => useQuery({ queryKey: ['chatTopic', topic], enabled: enabled && !!topic, retry: false, staleTime: 30_000, refetchInterval: 60_000,
  queryFn: async () => { const { data, error } = await supabase.rpc('chat_topic_ok', { p_topic: topic, p_speak: false }); return !error && data === true; } }).data === true;

// typing: the ids of others writing here now. ping(text) on every change; it speaks at most every 2.5 s.
export function useTyping(topic, meId, enabled = true) {
  const may = useMay(topic, enabled && !!meId); const { data: hidden } = useHiddenUserIds(enabled);
  const [who, setWho] = useState(EMPTY); const chan = useRef(null); const last = useRef(0); const timers = useRef(new Map());
  useEffect(() => {
    if (!may) return undefined;
    const drop = (id) => { clearTimeout(timers.current.get(id)); timers.current.delete(id); setWho((l) => (l.includes(id) ? l.filter((x) => x !== id) : l)); };
    const [c, leave] = join(topic, null, (e) => {
      const id = e.typing?.id; if (!id || id === meId) return;
      if (!e.typing.on) { drop(id); return; }
      clearTimeout(timers.current.get(id)); timers.current.set(id, setTimeout(() => drop(id), 5000)); setWho((l) => (l.includes(id) ? l : [...l, id]));
    });
    chan.current = c; const t = timers.current;
    return () => { chan.current = null; t.forEach(clearTimeout); t.clear(); setWho(EMPTY); leave(); };
  }, [may, topic, meId]);
  const ping = useCallback((text) => {
    const c = chan.current; if (!c?.ready) return; const on = !!text?.trim();
    if (on ? Date.now() - last.current < 2500 : !last.current) return;
    last.current = on ? Date.now() : 0; c.ch.send({ type: 'broadcast', event: 'typing', payload: { id: meId, on } });
  }, [meId]);
  return { typing: useMemo(() => who.filter((id) => !hidden?.has?.(id)), [who, hidden]), ping };
}

// Mounted once for the whole app: says I'm here while the app is on screen, if I chose to.
export function useSayOnline(meId, on) {
  useEffect(() => {
    if (!meId || !on) return undefined;
    const topic = `online:${meId}`; let c;
    const say = () => { if (!c?.ready) return; if (AppState.currentState === 'background' || AppState.currentState === 'inactive') c.ch.untrack(); else c.ch.track({ here: true }); };
    const [chan, leave] = join(topic, meId, (e) => { if (e.ready) say(); }); c = chan; say();
    const sub = AppState.addEventListener('change', say);
    return () => { sub.remove(); if (c.ready) c.ch.untrack(); leave(); };
  }, [meId, on]);
}
export function useIsOnline(otherId, enabled) {
  const topic = otherId ? `online:${otherId}` : null; const may = useMay(topic, enabled); const [on, setOn] = useState(false);
  useEffect(() => {
    if (!may) return undefined;
    const [c, leave] = join(topic, null, (e) => { if (e.people) setOn(!!e.people[otherId]); }); setOn(!!c.state[otherId]);
    return () => { setOn(false); leave(); };
  }, [may, topic, otherId]);
  return on;
}
