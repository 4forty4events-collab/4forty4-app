// What may be said about a fault. A report can hold ONLY: a sentence browsers themselves produce (from the list below), with
// names from our own code in it; where in our files it happened; the kind of screen; the browser's family. Everything else is
// dropped, because an error's text can carry what somebody typed, an address, a link or an id. Pure: tested by faults.test.mjs.
const NAME = '[A-Za-z_$][\\w$]{0,40}(?:(?:\\?)?\\.[A-Za-z_$][\\w$]{0,40}){0,5}';
const SENTENCES = [
  new RegExp(`^Cannot (?:read|set) propert(?:y|ies) (?:of (?:undefined|null))(?: \\((?:reading|setting) '${NAME}'\\))?`),
  new RegExp(`^(?:undefined|null) is not an object(?: \\(evaluating '${NAME}'\\))?`),
  new RegExp(`^${NAME} is not a (?:function|constructor)`), new RegExp(`^${NAME} is (?:not defined|undefined|null|not iterable)`),
  new RegExp(`^Can't find variable: ${NAME}`), new RegExp(`^can't access property "${NAME}", ${NAME} is (?:undefined|null)`),
  /^Maximum call stack size exceeded/, /^too much recursion/, /^Minified React error #\d{1,4}/, /^Invalid time value/, /^Invalid array length/,
  /^Rendered (?:more|fewer) hooks than/, /^Objects are not valid as a React child/, /^The quota has been exceeded/, /^out of memory/i,
];
const CHUNK = /Loading (?:module|chunk)|dynamically imported module|Importing a module script failed|error loading dynamically|Failed to load (?:module|script)|ChunkLoadError|LoadBundleFromServer/i;
const NAMES = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'QuotaExceededError', 'NotAllowedError', 'SecurityError', 'InvalidStateError', 'AbortError', 'NotFoundError', 'Error']);

export const isChunkFault = (e) => CHUNK.test(`${e?.name ?? ''} ${e?.message ?? ''}`);

export function sentence(e) {
  if (isChunkFault(e)) return 'a part of the app did not download';
  const m = String(e?.message ?? '');
  for (const re of SENTENCES) { const hit = re.exec(m); if (hit) return hit[0].slice(0, 160); }
  return 'other'; // never the text itself
}
// The first three places in our own files: file name without its hash, line and column. Never an address or a query.
export function places(stack) {
  const out = [];
  for (const m of String(stack ?? '').matchAll(/([A-Za-z_][\w-]{0,60}?)(?:-[0-9a-f]{16,40})?\.(?:js|bundle)(?:\?[^\s:)]*)?:(\d{1,7}):(\d{1,8})/g)) { out.push(`${m[1]}:${m[2]}:${m[3]}`); if (out.length === 3) break; }
  return out.join(' < ');
}
export function family(ua = '') {
  const v = (re) => re.exec(ua)?.[1];
  const os = /iPhone|iPad/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : 'computer';
  const b = /SamsungBrowser\/(\d+)/.test(ua) ? `samsung ${v(/SamsungBrowser\/(\d+)/)}` : /Edg\w*\/(\d+)/.test(ua) ? `edge ${v(/Edg\w*\/(\d+)/)}` : /(?:Firefox|FxiOS)\/(\d+)/.test(ua) ? `firefox ${v(/(?:Firefox|FxiOS)\/(\d+)/)}`
    : /(?:Chrome|CriOS)\/(\d+)/.test(ua) ? `chrome ${v(/(?:Chrome|CriOS)\/(\d+)/)}` : /Version\/(\d+).*Safari/.test(ua) ? `safari ${v(/Version\/(\d+)/)}` : 'other';
  return `${os} ${b}`;
}
export function describe(error, { kind, screen, release, ua } = {}) {
  const e = error && typeof error === 'object' ? error : {};
  return {
    kind: ['screen', 'app', 'start', 'quiet'].includes(kind) ? kind : 'quiet', name: NAMES.has(e.name) ? e.name : 'Error', detail: sentence(e), place: places(e.stack),
    screen: /^[A-Z][A-Za-z]{1,40}$/.test(screen ?? '') ? screen : null, release: /^[0-9a-f]{8}$/.test(release ?? '') ? release : null, browser: family(ua),
  };
}
