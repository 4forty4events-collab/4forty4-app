// Shared by the two videos: speech on this computer, filming a page frame by frame, and assembling.
// Nothing here is paid and nothing leaves the machine except the catalogue reads the app itself makes.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const R = createRequire(path.join(process.env.PW_DIR, 'x.js')); export const { chromium } = R('playwright-core');
export const ROOT = path.resolve(import.meta.dirname, '../..'); export const OUT = path.join(ROOT, 'dist-local/videos', process.env.CLEARED ? 'cleared' : ''); fs.mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const ff = (...a) => { const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...a], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr.slice(-1500)); };
export const length = (f) => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);

// Windows' own voice. The script is also written out, for a person to record over it.
export function speak(lines, dir) {
  fs.mkdirSync(dir, { recursive: true }); const at = (l) => path.join(dir, `${createHash('sha1').update(l).digest('hex').slice(0, 12)}.wav`);
  const need = lines.filter((l) => !fs.existsSync(at(l))).map((l) => ({ l, f: at(l) })); const list = path.join(dir, `lines-${process.pid}.json`); if (need.length) fs.writeFileSync(list, JSON.stringify(need));
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice('Microsoft Zira Desktop'); $s.Rate = 0; foreach ($x in (Get-Content -Raw -Encoding UTF8 '${list}' | ConvertFrom-Json)) { $s.SetOutputToWaveFile($x.f); $s.Speak([string]$x.l) }; $s.Dispose()`;
  if (need.length) { const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }); fs.rmSync(list, { force: true }); if (r.status) throw new Error(r.stderr); }
  return lines.map((l) => ({ file: at(l), s: length(at(l)) }));
}

// A soft dot where the person taps: the only thing drawn over the app.
const DOT = () => { addEventListener('pointerdown', (e) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(29,74,49,.35);border:2px solid rgba(255,255,255,.9);z-index:99999;pointer-events:none;transition:opacity .5s,transform .5s`; document.body.append(d); requestAnimationFrame(() => { d.style.opacity = 0; d.style.transform = 'scale(1.5)'; }); setTimeout(() => d.remove(), 600); }, true); };
export const dot = (ctx) => ctx.addInitScript(DOT);

// Records what is really on screen, at the page's own pixel density. A still screen sends no frames: the
// last one simply lasts longer.
export async function film(page, dir, run) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const cdp = await page.context().newCDPSession(page); const frames = [];
  cdp.on('Page.screencastFrame', (f) => { const n = `${String(frames.length).padStart(5, '0')}.jpg`; frames.push([n, Date.now()]); fs.writeFileSync(path.join(dir, n), Buffer.from(f.data, 'base64')); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await page.screenshot({ path: path.join(dir, 'first.jpg'), type: 'jpeg', quality: 92 }); const t0 = Date.now(); await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  const marks = await run(t0); const end = Date.now(); await cdp.send('Page.stopScreencast').catch(() => {}); await cdp.detach().catch(() => {});
  const all = [['first.jpg', t0], ...frames.filter((f) => f[1] < end)]; const list = all.map(([n, t], i) => `file '${n}'\nduration ${Math.max(0.001, ((all[i + 1]?.[1] ?? end) - t) / 1000).toFixed(3)}`).join('\n'); fs.writeFileSync(path.join(dir, 'list.txt'), `${list}\nfile '${all.at(-1)[0]}'\n`);
  return { marks, s: (end - t0) / 1000, frames: all.length };
}
const fam = (f, w) => { const d = path.join(ROOT, 'node_modules/@expo-google-fonts', f, w); return pathToFileURL(path.join(d, fs.readdirSync(d).find((x) => x.endsWith('.ttf')))).href; };
export const CSS = `@font-face{font-family:A;src:url(${fam('alexandria', '700Bold')});font-weight:700}@font-face{font-family:P;src:url(${fam('ibm-plex-sans', '400Regular')})}@font-face{font-family:P;src:url(${fam('ibm-plex-sans', '600SemiBold')});font-weight:600}*{margin:0;box-sizing:border-box}body{font-family:P;color:#161D17;overflow:hidden}`;
export const logo = pathToFileURL(path.join(ROOT, 'assets/brand/logo-symbol.png')).href;
let shop; export async function png(html, w, h, file) { shop ??= await (await chromium.launch({ channel: 'chrome', headless: true })).newPage(); await shop.setViewportSize({ width: w, height: h }); const f = path.join(OUT, `_card-${process.pid}.html`); fs.writeFileSync(f, `<!doctype html><meta charset=utf8><style>${CSS}</style><body style="width:${w}px;height:${h}px">${html}`); await shop.goto(pathToFileURL(f).href); await shop.evaluate(() => document.fonts.ready); await shop.screenshot({ path: file, omitBackground: true }); }
export const shut = async () => { await shop?.context().browser().close(); };
const srt = (t) => { const d = new Date(Math.round(t * 1000)).toISOString(); return d.slice(11, 23).replace('.', ','); };
export const captions = (rows) => rows.map((r, i) => `${i + 1}\n${srt(r.from)} --> ${srt(r.to)}\n${r.text}\n`).join('\n');
