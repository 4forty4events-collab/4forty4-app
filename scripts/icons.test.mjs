// The icon family: every name in ICON_NAMES draws its own glyph (none falls back to the
// placeholder square), the nav icons draw in both states, and every stroke uses the
// family's square ends and mitred corners unless it is a deliberate curve.
//
// Renders the real Icon.js / NavIcons.js with react-native-svg mapped onto plain SVG
// elements, so the output is actual SVG markup. ICON_SHEET=<file.html> writes a
// catalogue page of every icon, used for visual review.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const babel = require('@babel/core');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const compile = (src) => {
  const { code } = babel.transformFileSync(src, {
    babelrc: false, configFile: false,
    plugins: [
      [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }],
      require.resolve('@babel/plugin-transform-modules-commonjs'),
    ],
  });
  const dest = path.join(OUT, src);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, code);
  return dest;
};

const el = (tag) => (props) => {
  const p = {};
  for (const [k, v] of Object.entries(props)) {
    if (k === 'children' || k === 'style' || v === undefined) continue;
    p[k] = v;
  }
  return React.createElement(tag, p, props.children);
};
const svgStub = { __esModule: true, default: el('svg'), Svg: el('svg'), Path: el('path'), Circle: el('circle'), Rect: el('rect'), Line: el('line'), G: el('g') };
const theme = {
  colors: { textHi: '#17221A', textLo: '#4A564C', accent: '#1D4A31', mark: '#CBE94A', bgBase: '#FAF9F2' },
  isDark: false, strokeW: 1.75, useMirrored: () => false,
};

const origLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'react-native-svg') return svgStub;
  if (request.endsWith('lib/theme')) return theme;
  if (request === 'react' || request.startsWith('react/')) return origLoad.call(this, require.resolve(request), parent, isMain);
  return origLoad.call(this, request, parent, isMain);
};
globalThis.__DEV__ = true;
const warnings = [];
const warn = console.warn;
console.warn = (m) => warnings.push(String(m));

const { Icon, ICON_NAMES } = require(compile('components/ui/Icon.js'));
const Nav = require(compile('components/ui/NavIcons.js'));
Module._load = origLoad;
console.warn = warn;

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; };

const draw = (name, extra = {}) => renderToStaticMarkup(React.createElement(Icon, { name, size: 48, ...extra }));
const marks = {};
for (const name of ICON_NAMES) {
  marks[name] = draw(name);
  check(`icon ${name}`, () => {
    assert.ok(marks[name].startsWith('<svg'), name);
    assert.ok(!warnings.some((w) => w.includes(`"${name}"`)), `${name} fell back to the placeholder`);
  });
}
check('names are unique', () => assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length));
check('glyphs are distinct', () => {
  const seen = new Map();
  for (const n of ICON_NAMES) {
    if (n === 'back' || n === 'forward') continue; // aliases of the chevrons
    const k = marks[n];
    assert.ok(!seen.has(k), `${n} draws the same as ${seen.get(k)}`);
    seen.set(k, n);
  }
});
check('one stroke weight', () => {
  for (const n of ICON_NAMES) {
    const w = [...marks[n].matchAll(/stroke-width="([\d.]+)"/g)].map((m) => m[1]);
    assert.ok(w.every((x) => x === '1.75'), `${n} uses ${w}`);
  }
});
check('square-cut by default', () => {
  const square = ICON_NAMES.reduce((a, n) => a + (marks[n].match(/stroke-linecap="square"/g) ?? []).length, 0);
  const round = ICON_NAMES.reduce((a, n) => a + (marks[n].match(/stroke-linecap="round"/g) ?? []).length, 0);
  assert.ok(square > round * 4, `square ${square} vs round ${round}`);
});
check('unknown name falls back visibly', () => {
  warnings.length = 0;
  console.warn = (m) => warnings.push(String(m));
  draw('no-such-icon');
  console.warn = warn;
  assert.ok(warnings.some((w) => w.includes('no-such-icon')));
});
const navs = ['ExploreIcon', 'FeedIcon', 'TripsIcon', 'SavedIcon', 'ProfileIcon'];
for (const n of navs) {
  check(`nav ${n}`, () => {
    const off = renderToStaticMarkup(React.createElement(Nav[n], { active: false, size: 48 }));
    const on = renderToStaticMarkup(React.createElement(Nav[n], { active: true, size: 48 }));
    assert.notEqual(off, on, `${n} active state differs`);
    assert.ok(on.includes('#CBE94A'), `${n} active fills with lime`);
  });
}

if (process.env.ICON_SHEET) {
  const cell = (label, svg) => `<figure>${svg}<figcaption>${label}</figcaption></figure>`;
  const filled = ['pin', 'bookmark', 'heart', 'star', 'bell', 'comment', 'ticket', 'route', 'user', 'people'];
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:28px;background:#FAF9F2;color:#17221A;font:13px system-ui}
    h2{font:600 15px system-ui;margin:22px 0 10px} .g{display:grid;grid-template-columns:repeat(10,1fr);gap:6px}
    figure{margin:0;padding:12px 4px 8px;border-top:1px solid #DEDDCE;text-align:center} figcaption{margin-top:6px;color:#4A564C}
    .dark{background:#0F1611;color:#F3F3E9;padding:14px} .dark figure{border-color:#2B362D}</style>
    <h2>Icons</h2><div class="g">${ICON_NAMES.filter((n) => n !== 'back' && n !== 'forward').map((n) => cell(n, marks[n])).join('')}</div>
    <h2>Filled state</h2><div class="g">${filled.map((n) => cell(n, draw(n, { fill: true, color: '#1D4A31' }))).join('')}</div>
    <h2>Navigation</h2><div class="g">${navs.map((n) => cell(n.replace('Icon', ''), renderToStaticMarkup(React.createElement(Nav[n], { active: false, size: 48 })))).join('')}${navs.map((n) => cell('active', renderToStaticMarkup(React.createElement(Nav[n], { active: true, size: 48 })))).join('')}</div>
    <h2>At 20px</h2><div class="g">${ICON_NAMES.slice(6, 36).map((n) => cell('', draw(n, { size: 20 }))).join('')}</div>`;
  fs.writeFileSync(process.env.ICON_SHEET, html);
}

console.log(`icons: ${passed} checks passed`);
