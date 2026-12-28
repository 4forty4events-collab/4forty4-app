// The parts of a conversation that direct, group and outing chats share: answering, correcting,
// and sending a photo or an outing. The screens keep their own rules and their own look.
import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { errorText } from '../i18n/errors';
import { useLocale } from '../../providers/LocaleProvider';
import { editMessage, sendExtra, useChatExtras, usePhotosAvailable } from './extras';

// `keys`: what to read again after a change. `where`: direct | group | trip.
export function useComposer({ where, meId, to, keys, messages, enabled = true }) {
  const { t } = useLocale(); const qc = useQueryClient();
  const on = useChatExtras(!!meId && enabled); const photosOn = usePhotosAvailable(on && enabled);
  const [reply, setReply] = useState(null); const [edit, setEdit] = useState(null); const [photo, setPhoto] = useState(null); const [note, setNote] = useState(null);
  const refresh = useCallback(() => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k }))), [qc, JSON.stringify(keys)]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const photoIds = useMemo(() => messages.map((m) => m.photoId).filter(Boolean).sort(), [messages]);
  // Only each photo's shape: the picture itself is fetched by its bubble, and only if allowed.
  const { data: shapes } = useQuery({ queryKey: ['chatPhotoMeta', photoIds.join()], enabled: photoIds.length > 0, staleTime: Infinity, placeholderData: keepPreviousData,
    queryFn: async () => { const out = new Map(); for (let i = 0; i < photoIds.length; i += 100) { const { data, error } = await supabase.from('chat_photos').select('id, width, height').in('id', photoIds.slice(i, i + 100)); if (error) throw error; data.forEach((p) => out.set(p.id, p)); } return out; } });
  const clear = () => { setReply(null); setEdit(null); setPhoto(null); };
  const send = useCallback(async (v) => { await sendExtra({ meId, to, ...v }); await refresh(); }, [meId, JSON.stringify(to), refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveEdit = async (body) => {
    const m = edit; setEdit(null); setNote(null); if (body === m.body) return true;
    try { await editMessage(where, m.id, body); await refresh(); return true; } catch (e) { setNote(errorText(e, t)); return false; }
  };
  const sendOuting = async (trip) => { setNote(null); try { await send({ trip }); } catch (e) { setNote(errorText(e, t)); } };
  return { on, photosOn, reply, setReply: (m) => { setEdit(null); setReply(m); }, edit, setEdit: (m) => { setReply(null); setPhoto(null); setEdit(m); }, photo, setPhoto: (p) => { setEdit(null); setPhoto(p); }, note, setNote, clear, byId, shapes, send, saveEdit, sendOuting };
}
