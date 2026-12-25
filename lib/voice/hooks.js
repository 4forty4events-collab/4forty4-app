import { useMemo } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { fetchVoiceMeta, voiceAvailable } from './voiceRepository';

export const useVoiceAvailable = (enabled) => useQuery({ queryKey: ['voiceAvailable'], queryFn: voiceAvailable, enabled, staleTime: 10 * 60_000, retry: false }).data === true;

export function useVoiceMeta(messages) {
  const ids = useMemo(() => messages.map((m) => m.voiceId).filter(Boolean).sort(), [messages]);
  return useQuery({ queryKey: ['voiceMeta', ids.join()], queryFn: () => fetchVoiceMeta(ids), enabled: ids.length > 0, staleTime: Infinity, placeholderData: keepPreviousData }).data;
}
