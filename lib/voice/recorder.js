// Native apps: recording needs a native audio module that isn't in the build yet, so the
// microphone is not offered there. Playback of received notes is likewise web-only for now.
export const canRecord = () => false;
export async function startRecording() { throw new Error('unsupported'); }
