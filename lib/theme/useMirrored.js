import { useContext } from 'react';
import { Platform } from 'react-native';
import { LocaleContext } from '../../providers/LocaleProvider';

// True when the layout itself runs right to left: Arabic on web. Native layouts are not
// mirrored yet, so this stays false there even in Arabic.
export function useMirrored() {
  const locale = useContext(LocaleContext);
  return Platform.OS === 'web' && !!locale?.isRTL;
}
