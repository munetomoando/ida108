// webR 本体と R のパッケージを public/ に置く（GitHub Pages に同梱し、実行時に *.r-wasm.org へ通信しないため）。
//  1. node_modules/webr/dist → public/webr/（R.wasm・vfs など。テストやソースマップは除く）
//  2. content/packages.json のパッケージと、その依存（Depends・Imports・LinkingTo を再帰的に）を
//     repo.r-wasm.org から取り、public/webr-repo/bin/emscripten/contrib/<R の版>/ に PACKAGES の索引と .tgz で置く。
//     webR の installPackages（webr::install）は <repo>/bin/emscripten/contrib/<major.minor>/PACKAGES を読み、
//     <パッケージ>_<版>.tgz（索引つきの VFS イメージ）を取り込む（webR 0.6.0 の packages/webr/R/install.R）。
//  3. 使うパッケージの版と MD5 は content/packages.lock.json に固定する。索引や取ったファイルがこれと合わなければ止まる
//     （repo.r-wasm.org の版が上がっても、黙って別の版を同梱しない）。版を上げるときは、--refresh --write-lock で
//     取り直して一覧を書き直し、R のテストと E2E を通してからコミットする。
// 取得済みのファイルは取り直さない。索引から取り直すときは --refresh を付ける。
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'node_modules/webr/dist');
const outWebr = join(root, 'public/webr');
const UPSTREAM = 'https://repo.r-wasm.org';
const refresh = process.argv.includes('--refresh');
const writeLock = process.argv.includes('--write-lock');
const lockPath = join(root, 'content/packages.lock.json');

const webrVersion = JSON.parse(readFileSync(join(root, 'node_modules/webr/package.json'), 'utf8')).version;
if (webrVersion !== '0.6.0') throw new Error(`webR の版が想定（0.6.0）と違います: ${webrVersion}`);
// webR 0.6.0 は R 4.6.0 で作られている。R.wasm の中の版と食い違えば止める
const R_VER = '4.6';
if (!readFileSync(join(dist, 'R.wasm')).includes(Buffer.from(`/R-${R_VER}.`))) {
  throw new Error(`R.wasm の R の版が ${R_VER} ではありません。scripts/vendor-webr.mjs の R_VER を直してください`);
}

// ---- 1. webR 本体 ----
const skip = new Set(['tests', 'repl', 'webr.cjs', 'esbuild.d.ts']);
function copyIfChanged(src, dst) {
  const s = statSync(src);
  if (s.isDirectory()) {
    mkdirSync(dst, { recursive: true });
    for (const f of readdirSync(src)) copyIfChanged(join(src, f), join(dst, f));
    return;
  }
  if (existsSync(dst) && statSync(dst).size === s.size && statSync(dst).mtimeMs >= s.mtimeMs) return;
  cpSync(src, dst, { preserveTimestamps: true });
}
mkdirSync(outWebr, { recursive: true });
for (const f of readdirSync(dist)) {
  if (skip.has(f) || f.endsWith('.map')) continue;
  copyIfChanged(join(dist, f), join(outWebr, f));
}

// ---- 2. パッケージ ----
const contrib = `bin/emscripten/contrib/${R_VER}`;
const outRepo = join(root, 'public/webr-repo', contrib);
mkdirSync(outRepo, { recursive: true });
const wanted = JSON.parse(readFileSync(join(root, 'content/packages.json'), 'utf8'));
// R に最初から入っているパッケージ（webR の vfs にあるもの）は取らない
const builtin = new Set(['R', ...readdirSync(join(dist, 'vfs/usr/lib/R/library')).filter((f) => !f.includes('.'))]);

/** DCF 形式（PACKAGES）を { Package: {...} } に */
function parseDcf(text) {
  const out = {};
  for (const block of text.split(/\n\s*\n/)) {
    const rec = {};
    let key = null;
    for (const line of block.split('\n')) {
      if (/^\s/.test(line) && key) rec[key] += ` ${line.trim()}`;
      else {
        const m = line.match(/^([^:]+):\s*(.*)$/);
        if (m) { key = m[1]; rec[key] = m[2]; }
      }
    }
    if (rec.Package) out[rec.Package] = rec;
  }
  return out;
}
const depsOf = (rec) =>
  ['Depends', 'Imports', 'LinkingTo']
    .flatMap((f) => (rec[f] ?? '').split(','))
    .map((d) => d.trim().replace(/\s*\(.*\)$/, ''))
    .filter((d) => d && !builtin.has(d));

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} を取得できませんでした（${res.status}）`);
  return Buffer.from(await res.arrayBuffer());
}

const indexPath = join(outRepo, 'PACKAGES');
let index;
if (!refresh && existsSync(indexPath)) {
  index = parseDcf(readFileSync(indexPath, 'utf8'));
} else {
  console.log(`${UPSTREAM}/${contrib}/PACKAGES.gz から索引を取得します`);
  const all = parseDcf(gunzipSync(await download(`${UPSTREAM}/${contrib}/PACKAGES.gz`)).toString('utf8'));
  index = {};
  const todo = [...wanted];
  while (todo.length) {
    const p = todo.shift();
    if (index[p] || builtin.has(p)) continue;
    if (!all[p]) throw new Error(`パッケージ ${p} が ${UPSTREAM} にありません`);
    index[p] = all[p];
    todo.push(...depsOf(all[p]));
  }
}
const missing = wanted.filter((p) => !index[p]);
if (missing.length) throw new Error(`索引に ${missing.join(', ')} がありません。--refresh を付けて取り直してください`);

const names = Object.keys(index).sort();
const md5 = (buf) => createHash('md5').update(buf).digest('hex');

// 固定した一覧（packages.lock.json）と、索引の版・MD5 を比べる。合わなければ取りに行く前に止める
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null;
if (!writeLock) {
  if (!lock) throw new Error('content/packages.lock.json がありません。node scripts/vendor-webr.mjs --write-lock で作ってください');
  if (lock.webr !== webrVersion || lock.r !== R_VER) {
    throw new Error(`packages.lock.json の webR・R の版（${lock.webr}・${lock.r}）が、いまの版（${webrVersion}・${R_VER}）と違います`);
  }
  const want = lock.packages ?? {};
  const diff = [];
  for (const p of new Set([...Object.keys(want), ...names])) {
    const a = want[p];
    const b = index[p];
    if (!a) diff.push(`${p}: 一覧にないパッケージが索引にあります（${b.Version}）`);
    else if (!b) diff.push(`${p}: 一覧のパッケージ（${a.version}）が索引にありません`);
    else if (a.version !== b.Version) diff.push(`${p}: 一覧は ${a.version}、索引は ${b.Version}`);
    else if (b.MD5sum && a.md5 !== b.MD5sum) diff.push(`${p}: MD5 が一覧と索引で違います`);
  }
  if (diff.length) {
    throw new Error(`パッケージが content/packages.lock.json と合いません。\n  ${diff.join('\n  ')}\n` +
      '版を上げるときは --refresh --write-lock で一覧を書き直し、テストを通してからコミットしてください');
  }
}

for (const p of names) {
  const rec = index[p];
  const file = `${p}_${rec.Version}.tgz`;
  const dst = join(outRepo, file);
  const md5ok = (buf) => !rec.MD5sum || md5(buf) === rec.MD5sum;
  if (existsSync(dst) && md5ok(readFileSync(dst))) continue;
  console.log(`取得: ${file}`);
  const buf = await download(`${UPSTREAM}/${contrib}/${file}`);
  if (!md5ok(buf)) throw new Error(`${file} の MD5 が索引と一致しません`);
  writeFileSync(dst, buf);
}
// 置いたファイルの MD5 を、固定した一覧と比べる（--write-lock のときは、いまの中身で一覧を書く）
const actual = Object.fromEntries(names.map((p) => [p, { version: index[p].Version, md5: md5(readFileSync(join(outRepo, `${p}_${index[p].Version}.tgz`))) }]));
if (writeLock) {
  writeFileSync(lockPath, JSON.stringify({ webr: webrVersion, r: R_VER, packages: actual }, null, 2) + '\n');
  console.log(`content/packages.lock.json を書きました（${names.length} パッケージ）`);
} else {
  const bad = names.filter((p) => actual[p].md5 !== lock.packages[p].md5);
  if (bad.length) throw new Error(`置いたファイルの MD5 が content/packages.lock.json と違います: ${bad.join(', ')}`);
}

// 取ったものだけの索引を書く（available.packages は PACKAGES.gz か PACKAGES を読む）
const dcf = names
  .map((p) => Object.entries(index[p]).map(([k, v]) => `${k}: ${v}`).join('\n'))
  .join('\n\n') + '\n';
writeFileSync(indexPath, dcf);
writeFileSync(join(outRepo, 'PACKAGES.gz'), gzipSync(dcf));

// ---- 容量 ----
function du(dir) {
  let n = 0;
  for (const f of readdirSync(dir)) {
    const s = statSync(join(dir, f));
    n += s.isDirectory() ? du(join(dir, f)) : s.size;
  }
  return n;
}
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const a = du(outWebr);
const b = du(join(root, 'public/webr-repo'));
console.log(`webR ${webrVersion}（R ${R_VER}）: public/webr ${mb(a)}、public/webr-repo ${mb(b)}（${names.length} パッケージ: ${names.join(', ')}）、合計 ${mb(a + b)}`);
