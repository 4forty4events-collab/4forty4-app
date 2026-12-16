// One save behaviour for every card list (Feed, Discover): the bookmark state comes from
// the account when signed in, or from this device for guests (lib/guestSaves.js, moved
// into the account on sign-in). Reloads when the screen regains focus, so a save made on
// a place page shows when you come back.
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../providers/SessionProvider';
import { addSave, removeSave, fetchSavedKeys } from './saves';
import { getGuestSaves, setGuestSave } from './guestSaves';

export const saveKey = (it) => (it ? `${it.kind === 'event' ? 'event' : 'venue'}-${it.id}` : null);

export function useSaveToggle() {
  const { session, loading } = useSession();
  const userId = session?.user?.id ?? null;
  const [savedMap, setSavedMap] = useState({});
  const [guestNote, setGuestNote] = useState(false);
  const qc = useQueryClient();
  const retaste = () => qc.invalidateQueries({ queryKey: ['taste'] }); // saves shape For you

  const reload = useCallback(() => {
    if (loading) return () => {};
    let cancelled = false;
    const load = userId
      ? fetchSavedKeys(userId)
      : getGuestSaves().then((rows) => new Set(rows.map((r) => `${r.kind}-${r.id}`)));
    load.then((keys) => { if (!cancelled) setSavedMap(Object.fromEntries([...keys].map((k) => [k, true]))); }).catch(() => {});
    return () => { cancelled = true; };
  }, [userId, loading]);
  useFocusEffect(reload);

  const toggle = useCallback((target, next) => {
    const key = saveKey(target);
    if (!key || !target.id) return;
    const kind = target.kind === 'event' ? 'event' : 'venue';
    setSavedMap((m) => ({ ...m, [key]: next }));
    const undo = () => setSavedMap((m) => ({ ...m, [key]: !next }));
    if (!userId) {
      setGuestSave(kind, target.id, next ? 'favorite' : null).then(() => { retaste(); if (next) setGuestNote(true); }).catch(undo);
      return;
    }
    (next ? addSave(userId, kind, target.id) : removeSave(userId, kind, target.id)).then(retaste, undo);
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!guestNote) return undefined;
    const t = setTimeout(() => setGuestNote(false), 6000);
    return () => clearTimeout(t);
  }, [guestNote]);

  return { savedMap, isSaved: (it) => !!savedMap[saveKey(it)], toggle, guestNote, dismissNote: () => setGuestNote(false) };
}
