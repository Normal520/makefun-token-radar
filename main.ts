// Token Radar entry point (Node 22, standard library only).
//
// Reads the sealed snapshot, scores every pre-token protocol with radar-2
// (lib/model.ts), and writes the entry's output directory:
//
//   board.json    the ranked board (watchlist + 160 early rows)
//   data.js       the dashboard's dataset, written beside the page
//   dashboard/    this repository's dashboard/, copied as-is
//   screenshots/  this repository's screenshots/, copied as-is
//   dossier.json  buildDossier's dossier of dashboard/ + screenshots/
//
// Usage outside the grader's container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|dir>
//
// Inside the grader's container the input defaults to /input and the output
// to /output (or MAKEFUN_OUTPUT_DIR when set). The program is deterministic:
// the same snapshot bytes always produce the same output bytes, so the
// grader's two runs agree. It never touches the network.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Caps the scorer holds the entry to (reference/gate.json). */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_MAX_COUNT = 4;
const SCREENSHOT_MAX_BYTES = 524_288;
const DASHBOARD_MAX_FILES = 400;
const DASHBOARD_MAX_BYTES = 4_194_304;
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Value of `--name <value>` or `--name=<value>`, else `fallback`. */
function flagValue(name: string, fallback: string): string {
  const argv = process.argv;
  const at = argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < argv.length) return argv[at + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

/** Refuse with a message on stderr and a non-zero exit. */
function fail(message: string, code: number): never {
  process.stderr.write(`token-radar: ${message}\n`);
  process.exit(code);
}

const inputArg = flagValue('input', '/input');
const snapshotPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  fail(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory>`, 2);
}
const outputDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const dashboardDir = join(repoRoot, 'dashboard');
const screenshotsDir = join(repoRoot, 'screenshots');
if (!existsSync(join(dashboardDir, 'index.html'))) {
  fail(`no dashboard/index.html in ${dashboardDir}: the dashboard must exist before this program runs`, 2);
}
if (!existsSync(screenshotsDir)) {
  fail(`no screenshots/ in ${screenshotsDir}: hand in 3 screenshots (board, detail, filtered)`, 2);
}

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`, 1);

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outputDir, 'data.js'), dataScript(radar));

/** Copy a directory's regular files (skipping dot-names) into `to`; returns the names copied. */
function copyDir(from: string, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyDir(dashboardDir, join(outputDir, 'dashboard'));
// The gate requires the copied dashboard to hold index.html and at least one
// .css and one .js file: refuse now rather than handing in a page that
// cannot render.
if (!dashboardFiles.includes('index.html')) {
  fail('dashboard/ holds no index.html after copying', 1);
}
if (!dashboardFiles.some((f) => f.endsWith('.css'))) {
  fail('dashboard/ holds no .css file after copying', 1);
}
if (!dashboardFiles.some((f) => f.endsWith('.js'))) {
  fail('dashboard/ holds no .js file after copying', 1);
}
const shotNames = copyDir(screenshotsDir, join(outputDir, 'screenshots'));
if (shotNames.length < 3) {
  fail(`screenshots/ holds ${shotNames.length} image${shotNames.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`, 1);
}
for (const name of shotNames) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`, 1);
}

// The dossier is written last: the scorer rebuilds it from this output
// directory and compares bytes, so it must be built from the files above.
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: { max: SCREENSHOT_MAX_COUNT, max_bytes: SCREENSHOT_MAX_BYTES },
    dashboard: { max_files: DASHBOARD_MAX_FILES, max_bytes: DASHBOARD_MAX_BYTES },
  }),
);

process.stdout.write(
  `token-radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token-radar: wrote ${join(outputDir, 'board.json')}, ${join(outputDir, 'data.js')}, dashboard (${dashboardFiles.length} files), screenshots (${shotNames.length} images), ${join(outputDir, 'dossier.json')}\n`,
);
