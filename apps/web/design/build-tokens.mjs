// Writes src/app/tokens.css from design/tokens.json: the one source for the app and the published design system.
// Run after changing tokens.json:  node apps/web/design/build-tokens.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const t = JSON.parse(readFileSync(join(here, 'tokens.json'), 'utf8'));
const [first, ...rest] = t.color.themes.map((x) => x.id);
const val = (v, theme) => (typeof v === 'string' ? v : v[theme] ?? v[first]);
const themed = [...t.color.tokens, ...(t.shadow?.tokens ?? [])];
const block = (theme) => themed.map((x) => `  --${x.name}: ${val(x.value, theme)};`).join('\n');
const fixed = [...t.spacing.tokens, ...t.radius.tokens].map((x) => `  --${x.name}: ${x.value};`).join('\n');

const css = `/* ${t.name} design tokens: generated from design/tokens.json by design/build-tokens.mjs. Do not edit by hand. */
:root {
  color-scheme: ${first};
${block(first)}
${fixed}
}
${rest.map((id) => `/* ${id}: chosen in the app, or by the system setting when nothing is chosen */
:root[data-theme="${id}"] {
  color-scheme: ${id};
${block(id)}
}
@media (prefers-color-scheme: ${id}) {
  :root:not([data-theme="${first}"]) {
    color-scheme: ${id};
${block(id).replace(/^/gm, '  ')}
  }
}`).join('\n')}
`;
writeFileSync(join(here, '../src/app/tokens.css'), css);
console.log(`tokens.css: ${themed.length} themed, ${t.spacing.tokens.length + t.radius.tokens.length} fixed, themes ${[first, ...rest].join(', ')}`);
