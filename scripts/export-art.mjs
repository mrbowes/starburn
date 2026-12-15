// Exports every art-src/**/*.aseprite file to client/art/<name>.png + .json using Aseprite's command line.
// Layers named "Armor" and "Armor-r1" … "Armor-r3" are exported on their own as <name>.armor.png, <name>.armor-r1.png …
// (and left out of the base sheet).
//
// Usage: npm run art            (all files)
//        npm run art skeleton   (only files whose name contains "skeleton")
// Finds Aseprite in the usual install folders, Steam libraries and the Windows registry.
// If yours is elsewhere, put its full path in a file named .aseprite-path at the repo root.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync, mkdirSync, readFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'art-src'), OUT = join(root, 'client', 'art');
const filter = (process.argv[2] || '').toLowerCase();

// Where Aseprite might be. First match wins; set ASEPRITE (or put the path in a file named
// .aseprite-path at the repo root) to choose one yourself.
function findAseprite() {
  const list = [];
  const add = p => { if (p) list.push(p.trim().replace(/^"|"$/g, '')); };
  add(process.env.ASEPRITE);
  const saved = join(root, '.aseprite-path');
  if (existsSync(saved)) add(readFileSync(saved, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[0]);
  if (process.platform === 'win32') {
    const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)'];
    for (const d of pf) if (d) add(join(d, 'Aseprite', 'Aseprite.exe'));
    if (process.env.LOCALAPPDATA) add(join(process.env.LOCALAPPDATA, 'Programs', 'Aseprite', 'Aseprite.exe'));
    if (process.env.APPDATA) add(join(process.env.APPDATA, 'itch', 'apps', 'aseprite', 'Aseprite.exe'));
    // Steam, including libraries on other drives.
    const steams = pf.filter(Boolean).map(d => join(d, 'Steam'));
    for (const steam of steams) {
      add(join(steam, 'steamapps', 'common', 'Aseprite', 'Aseprite.exe'));
      const vdf = join(steam, 'steamapps', 'libraryfolders.vdf');
      if (existsSync(vdf)) for (const m of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g))
        add(join(m[1].replace(/\\\\/g, '\\'), 'steamapps', 'common', 'Aseprite', 'Aseprite.exe'));
    }
    for (const L of 'DEFGH') add(`${L}:\\SteamLibrary\\steamapps\\common\\Aseprite\\Aseprite.exe`);
    // Installers (including Steam's) record where they put it in the registry.
    for (const key of ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
      'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
      'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall']) {
      try {
        const out = execFileSync('reg', ['query', key, '/s', '/f', 'Aseprite', '/d'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        for (const m of out.matchAll(/REG_(?:EXPAND_)?SZ\s+(.+)/g)) {
          const v = m[1].trim().replace(/^"|"$/g, '').replace(/,\d+$/, '');
          add(/\.exe$/i.test(v) ? v : join(v, 'Aseprite.exe'));
        }
      } catch {}
    }
  } else {
    add('/Applications/Aseprite.app/Contents/MacOS/aseprite');
    add(`${process.env.HOME}/Library/Application Support/Steam/steamapps/common/Aseprite/Aseprite.app/Contents/MacOS/aseprite`);
    add(`${process.env.HOME}/.steam/steam/steamapps/common/Aseprite/aseprite`);
  }
  return list.find(p => { try { return existsSync(p) && statSync(p).isFile(); } catch { return false; } }) || 'aseprite';
}
const aseprite = findAseprite();

const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = existsSync(SRC) ? walk(SRC).filter(f => /\.(aseprite|ase)$/i.test(f) && basename(f).toLowerCase().includes(filter)) : [];
if (!files.length) { console.log(`No .aseprite files${filter ? ` matching "${filter}"` : ''} in art-src/.`); process.exit(0); }
mkdirSync(OUT, { recursive: true });

const run = args => execFileSync(aseprite, ['-b', ...args], { encoding: 'utf8' });
const sheetArgs = name => ['--sheet', join(OUT, `${name}.png`), '--data', join(OUT, `${name}.json`), '--format', 'json-array',
  '--list-tags', '--list-slices', '--sheet-type', 'rows', '--filename-format', '{title} {frame}'];

let ok = 0;
for (const file of files) {
  const name = basename(file).replace(/\.(aseprite|ase)$/i, '').toLowerCase();
  try {
    const layers = run(['--list-layers', file]).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    // Armor layers: "Armor" (plain), and optionally "Armor-r1", "Armor-r2", "Armor-r3" for magic, rare and legendary.
    const armors = layers.filter(l => /^armor(-r[123])?$/i.test(l));
    if (armors.length) {
      run([...armors.flatMap(l => ['--ignore-layer', l]), file, ...sheetArgs(name)]);
      for (const l of armors) run(['--layer', l, file, ...sheetArgs(`${name}.${l.toLowerCase()}`)]);
      console.log(`✓ ${name} (+ ${armors.join(', ')})`);
    } else {
      run([file, ...sheetArgs(name)]);
      console.log(`✓ ${name}`);
    }
    ok++;
  } catch (e) {
    console.error(`✗ ${name}: ${e.message.split('\n')[0]}`);
    if (e.code === 'ENOENT') {
      console.error(`\nCouldn't find Aseprite. Tell the script where it is, once:
  1. In Aseprite's install folder, find Aseprite.exe. (Steam: right-click Aseprite > Manage > Browse local files.)
  2. Shift + right-click Aseprite.exe > "Copy as path".
  3. In this window, type  Set-Content .aseprite-path  then a space, paste (Ctrl+V) and press Enter. It looks like:
       Set-Content .aseprite-path "C:\\Program Files\\Aseprite\\Aseprite.exe"
  4. Run npm run art again.`);
      process.exit(1);
    }
  }
}
console.log(`\nExported ${ok} of ${files.length} file(s) to client/art/. Run "npm run dev:client" to see them in the game.`);
