// Parses every ```mermaid block in the given Markdown files with Mermaid's own
// parser (the one GitHub renders with), so a typo shows up here instead of as an
// error box on the page.
//
// Nothing here is a dependency of the repository. Install the two packages
// anywhere you like and point MERMAID_DIR at that folder:
//
//   mkdir /tmp/mermaid-check && cd /tmp/mermaid-check
//   npm init -y && npm install mermaid@11 jsdom
//   MERMAID_DIR=/tmp/mermaid-check node docs/tutorial/tools/check-mermaid.mjs docs/tutorial/*.md
//
// Exit code: 0 all diagrams parse, 1 at least one does not, 2 not set up.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.MERMAID_DIR;
if (!dir) {
  console.error('Set MERMAID_DIR to a folder whose node_modules contains mermaid and jsdom.');
  process.exit(2);
}

const mermaidEntry = resolve(dir, 'node_modules/mermaid/dist/mermaid.core.mjs');
if (!existsSync(mermaidEntry)) {
  console.error(`Cannot find ${mermaidEntry}. Run: npm install mermaid@11 jsdom  (inside ${dir})`);
  process.exit(2);
}

// Mermaid expects a browser. jsdom provides just enough of one for parsing.
const { JSDOM } = createRequire(join(resolve(dir), 'package.json'))('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
for (const name of ['DOMParser', 'Element', 'HTMLElement', 'SVGElement']) {
  globalThis[name] = dom.window[name];
}

const { default: mermaid } = await import(pathToFileURL(mermaidEntry).href);
mermaid.initialize({ startOnLoad: false });

let total = 0;
let failures = 0;

for (const file of process.argv.slice(2)) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/^```mermaid\n([\s\S]*?)^```/gm)) {
    total += 1;
    const line = text.slice(0, match.index).split('\n').length;
    try {
      await mermaid.parse(match[1]);
    } catch (error) {
      failures += 1;
      const reason = String(error?.message ?? error).split('\n').slice(0, 4).join(' | ');
      console.log(`FAIL  ${file}:${line}  ${reason}`);
    }
  }
}

console.log(`${total} diagram(s), ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
