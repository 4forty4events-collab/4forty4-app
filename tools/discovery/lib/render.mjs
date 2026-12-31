// Rendered HTML for JavaScript-built sites, via the installed Microsoft Edge in headless
// mode (--dump-dom). Throwaway profile per call; no automation library needed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const EDGE = [process.env.EDGE_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => p && fs.existsSync(p));

export function render(url, { timeoutMs = 40000, budgetMs = 9000 } = {}) {
  if (!EDGE) return Promise.resolve(null);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-render-'));
  return new Promise((resolve) => {
    const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio', `--user-data-dir=${prof}`,
      '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 open-travel-research/1.0',
      `--virtual-time-budget=${budgetMs}`, '--dump-dom', url];
    const child = spawn(EDGE, args, { windowsHide: true });
    let out = ''; child.stdout.on('data', (d) => { if (out.length < 4_000_000) out += d; });
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.on('close', () => { clearTimeout(t); fs.rmSync(prof, { recursive: true, force: true }); resolve(out.length > 200 ? out : null); });
    child.on('error', () => { clearTimeout(t); resolve(null); });
  });
}

// Heuristic: the HTML is an app shell with little readable text.
export function looksEmpty(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length < 800 || /<div id=["'](root|app|__next|___gatsby)["']>\s*<\/div>|<app-root/i.test(html);
}
