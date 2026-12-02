import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { apps } from '../src/apps.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const glyphs = JSON.parse(readFileSync(join(root, 'src/icon-glyphs.json'), 'utf8'));
const palette = {
  daily: ['#3679df', '#203d88'],
  life: ['#4c729d', '#344264'],
  home: ['#267d72', '#194744'],
  food: ['#ba5c45', '#743935'],
  shopping: ['#a66c35', '#62462d'],
  health: ['#378067', '#215145'],
  finance: ['#477a62', '#274337'],
  travel: ['#377fa4', '#22476e'],
  learning: ['#6767ad', '#42447e'],
  leisure: ['#8a64a8', '#543b71'],
  relationships: ['#ad5d81', '#68384e'],
  productivity: ['#556bcc', '#344788'],
  business: ['#42628a', '#293958'],
  utility: ['#596e82', '#343e56'],
};
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const selected = new Set(process.argv.slice(2));
assert(Object.keys(glyphs).length === apps.length, 'Each generated app must have one glyph');
for (const id of selected) assert(Object.hasOwn(glyphs, id), 'Unknown icon: ' + id);

const jobs = [];
for (const { id, categories } of apps) {
  if (selected.size && !selected.has(id)) continue;
  const [light, dark] = palette[categories[0]];
  const glyph = glyphs[id];
  assert(glyph, 'Missing icon for ' + id);
  const shapes = glyph.shapes.map(([tag, attributes]) =>
    '<' + tag + Object.entries(attributes).map(([key, value]) => ' ' + key + '="' + xml(value) + '"').join('') + '/>').join('');
  const image = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    <defs><linearGradient id="brand" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
    <rect x="4" y="4" width="248" height="248" rx="56" fill="url(#brand)"/>
    <rect x="13" y="13" width="230" height="230" rx="48" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2"/>
    <path d="M27 180Q119 214 227 162v35q0 31-31 31H59q-32 0-32-32z" fill="#fff" opacity=".055"/>
    <g transform="translate(44 44) scale(7)" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>
  </svg>`;
  const dir = join(root, 'apps', id, 'assets');
  mkdirSync(dir, { recursive: true });
  jobs.push({ image, path: join(dir, 'icon.png') });
}
execFileSync(process.env.XOPC_ICON_PYTHON || 'python3', ['-c', `
import json
import sys
from cairosvg import svg2png

for icon in json.load(sys.stdin):
    svg2png(bytestring=icon["image"].encode(), write_to=icon["path"])
`], { input: JSON.stringify(jobs), stdio: ['pipe', 'inherit', 'inherit'] });
console.log((selected.size || apps.length) + ' app icons rendered');
