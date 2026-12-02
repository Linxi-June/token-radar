// Token Launch Radar — entrypoint (Node 22, standard library only, model radar-2).
//
// What running this file does, in order:
//   1. Locates the sealed snapshot: --input may name the JSON file itself or the directory
//      holding it; with no flag it defaults to /input, where the grader mounts the snapshot.
//   2. Scores every rankable pre-token protocol with the model in lib/model.ts and refuses
//      to write anything when the resulting board fails the gate's own shape checks.
//   3. Emits board.json (the ranked board) and data.js (the dashboard's dataset) into the
//      output directory: --output, else $MAKEFUN_OUTPUT_DIR, else /output.
//   4. Copies this repository's dashboard/ and screenshots/ next to them; the screenshots
//      folder must hold at least the three views the rules ask for.
//   5. Writes dossier.json last of all, through the vendored buildDossier, because the
//      scorer rebuilds that file from the finished output and compares it byte for byte.
//
// Trying it outside the grader's container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));

// The dossier caps the scorer enforces; naming them here keeps the call below readable.
const DOSSIER_TEXT_MAX = 65_536;
const DOSSIER_SHOTS = { max: 4, max_bytes: 524_288 };
const DOSSIER_DASHBOARD = { max_files: 400, max_bytes: 4_194_304 };
const SHOT_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Reads `--flag value` or `--flag=value` from argv, falling back when the flag is absent. */
function flagValue(flag: string, fallback: string): string {
  const prefix = `--${flag}=`;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  const at = process.argv.indexOf(`--${flag}`);
  if (at !== -1 && process.argv[at + 1] !== undefined) return process.argv[at + 1]!;
  return fallback;
}

/** Stops the run with a message on stderr and a nonzero exit code. */
function die(message: string, code: number): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

const inputGiven = flagValue('input', '/input');
const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : join(inputGiven, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  die(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
}
const outputDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) die(`the model wrote a board the gate refuses: ${problem}`, 1);

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(outputDir, 'data.js'), dataScript(radar));

/** Copies the regular, non-hidden files of one folder into another; returns the names copied. */
function mirrorFolder(fromDir: string, toDir: string): string[] {
  const names: string[] = [];
  if (!existsSync(fromDir)) return names;
  mkdirSync(toDir, { recursive: true });
  for (const name of readdirSync(fromDir)) {
    if (name.startsWith('.')) continue;
    const sourcePath = join(fromDir, name);
    if (!statSync(sourcePath).isFile()) continue;
    copyFileSync(sourcePath, join(toDir, name));
    names.push(name);
  }
  return names;
}

mirrorFolder(join(repoDir, 'dashboard'), join(outputDir, 'dashboard'));
const shotNames = mirrorFolder(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'));
if (shotNames.length < 3) {
  die(`screenshots/ holds ${shotNames.length} image(s): hand in 3 — the board, a detail view and a filtered view`, 1);
}
const badName = shotNames.find((name) => !SHOT_NAME_OK.test(name));
if (badName !== undefined) {
  die(`screenshots/${badName}: a name is letters, digits and . _ -, 1 to 128 characters`, 1);
}

// Written last on purpose: the dossier summarises the output the lines above just produced.
const dossierText = buildDossier(outputDir, {
  text_max_bytes: DOSSIER_TEXT_MAX,
  screenshots: DOSSIER_SHOTS,
  dashboard: DOSSIER_DASHBOARD,
});
writeFileSync(join(outputDir, 'dossier.json'), dossierText);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols scanned, ${snapshot.watchlist.length} on the watchlist, ` +
    `${board.length} pre-token rows ranked (${radar.early_size} early finds, ${radar.live_size} live set aside)\n` +
    `token radar: wrote board.json, data.js, dashboard/, screenshots/ (${shotNames.length} images) and dossier.json under ${outputDir}\n`,
);
