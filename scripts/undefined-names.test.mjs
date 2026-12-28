// Every name used in the app must exist: a missing import builds without a word and crashes the
// screen when it opens. TypeScript reads the plain JavaScript and reports only unknown names.
import ts from 'typescript'; import fs from 'node:fs'; import path from 'node:path';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.jsx?$/.test(e.name) ? [path.join(d, e.name)] : []));
const files = ['App.js', 'index.js', ...['screens', 'components', 'lib', 'providers', 'navigation', 'hooks'].filter((d) => fs.existsSync(d)).flatMap(walk)].filter((f) => fs.existsSync(f));
const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, noResolve: true, skipLibCheck: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [] });
const GLOBALS = new Set(['process', 'require', 'module', '__DEV__', 'global', 'Buffer']);
const bad = files.flatMap((f) => program.getSemanticDiagnostics(program.getSourceFile(f)).filter((d) => [2304, 2552, 18004].includes(d.code)).map((d) => ({ d, name: /'([^']+)'/.exec(ts.flattenDiagnosticMessageText(d.messageText, ' '))?.[1] })).filter((x) => !GLOBALS.has(x.name)).map((x) => `${f}:${x.d.file.getLineAndCharacterOfPosition(x.d.start).line + 1} ${x.name}`));
console.log(`${files.length} files, ${bad.length} unknown names`); bad.forEach((b) => console.log('  ', b)); process.exit(bad.length ? 1 : 0);
