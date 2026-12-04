// Chainwords: the hand-in (Node 22, standard library only). The game is the
// static files under game/ plus the screenshots/ the maker took of it, and this
// program hands them in: it copies both to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: at most 4 screenshots of 256 KiB, at most 993 files and
// 48 MiB under game/, and the dossier text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  console.log(`dossier.json written (${dossier.length} bytes): game/ + ${shots.length} screenshots`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: buildDossier refuses this entry:');
  for (const line of quickChecks(out)) console.error(`  ${line}`);
  console.error(`  (buildDossier stopped at the first it met: ${err.message})`);
  process.exitCode = 1;
}

/**
 * A short, local read of what buildDossier would refuse: the game folder, its
 * index.html, and the screenshots with their sizes. Only directory listings and
 * each screenshot's first bytes are read; nothing is decided here, the library
 * decides, this just names the likely cause before you submit.
 */
function quickChecks(dir: string): string[] {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  const index = join(gameDir, 'index.html');
  try {
    if (!statSync(gameDir).isDirectory()) found.push('dossier: game/ is missing or not a directory');
  } catch {
    found.push('dossier: game/ is missing or not a directory');
  }
  try {
    const size = statSync(index).size;
    if (size > 1048576) found.push(`dossier cap: game/index.html is ${size} bytes (max 1,048,576)`);
  } catch {
    found.push('dossier: game/index.html is missing');
  }
  const shotsDir = join(dir, 'screenshots');
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  } catch {
    found.push('dossier: screenshots/ is missing or not a directory');
  }
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
  if (shots.length > 4) found.push(`dossier cap: screenshots/ has ${shots.length} files (max 4)`);
  for (const name of shots) {
    const path = join(shotsDir, name);
    const size = statSync(path).size;
    if (size > 262144) found.push(`dossier cap: screenshots/${name} is ${size} bytes (max 262,144)`);
  }
  return found;
}
