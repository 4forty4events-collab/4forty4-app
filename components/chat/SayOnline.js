import { useSession } from '../../providers/SessionProvider';
import { useSettings } from '../../lib/profile/hooks';
import { useSayOnline } from '../../lib/chat/live';

// Says "I'm here" while the app is on screen, only for someone who chose to (Settings).
export function SayOnline() {
  const { session } = useSession(); const meId = session?.user?.id ?? null;
  const { data: settings } = useSettings(meId);
  useSayOnline(meId, settings?.showOnline === true);
  return null;
}
