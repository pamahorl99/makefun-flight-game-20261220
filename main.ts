// Aurora Post hand-in program (Node 22, standard library only).
// The game itself is the static site under game/ — plain files a desktop
// browser plays offline, no build step and no network. This program copies
// game/ and screenshots/ beside it into the output directory (/output in
// the grader, MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json there
// with the kit's vendored buildDossier, under the scorer's caps, so the
// judge reads exactly the screenshots and source that were handed in.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps: dossier text, at most four screenshots of 256 KiB,
// and game/ within its file-count, size and path-length limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function handIn(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  const shots = join(here, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(out, 'screenshots'), { recursive: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
}

try {
  handIn();
  console.log(`Aurora Post handed in: game/, screenshots/ and dossier.json are in ${out}`);
} catch (err) {
  // The grader keeps this program's output, so a local run is where a
  // refusal is read: name it plainly and fail, never hand in half a game.
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused — ${err.message}`);
    console.error('Check screenshots/ holds 3–4 images under 256 KiB and game/index.html exists.');
  } else {
    console.error(`main.ts: hand-in failed — ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exitCode = 1;
}
