import { createContext, useContext } from 'react';
// available: false, or { kinds: [...], video }. { available, call, start(kind, target, { video, title }) } — filled in by CallHost.
export const CallContext = createContext({ available: false, call: null, start: () => {}, prepare: () => {} });
export const useCalls = () => useContext(CallContext);
