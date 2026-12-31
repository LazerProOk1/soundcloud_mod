// Writes docs/licenses.md: every library inside the app, with the text of its license.
// Run from the root of the repository after a dependency was added or updated:
//   node scripts/licenses.mjs
// Needs the packages of desktop/ installed and cargo; both only read what the lock files name.
import { execFileSync, execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const OUT = 'docs/licenses.md';
/** What releases are built for: each system brings libraries of its own. */
const TARGETS = [
  'x86_64-pc-windows-msvc',
  'x86_64-unknown-linux-gnu',
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
];
/** Among the dependencies, but only at work while the window is built (i18next asks for the types). */
const BUILD_ONLY = new Set(['@tailwindcss/vite', 'typescript']);
const LICENSE_FILE = /^(un)?licen[cs]e|^copying|^notice|^copyright/i;
const NOT_TEXT = /\.(rs|js|mjs|cjs|ts|json|html|toml|py|spdx|svg)$/i;
const SKIPPED_FOLDERS = /^(node_modules|tests?|examples?|benches|\.git)$/i;
const MAX_BUFFER = 256 * 1024 * 1024;

/** Files with a license in a package, also one folder down: `opus/COPYING` of a bundled C library. */
function licenseTexts(folder, depth = 0) {
  const texts = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isFile() && LICENSE_FILE.test(entry.name) && !NOT_TEXT.test(entry.name)) {
      texts.push(readFileSync(path, 'utf8'));
    } else if (entry.isDirectory() && depth < 1 && !SKIPPED_FOLDERS.test(entry.name)) {
      texts.push(...licenseTexts(path, depth + 1));
    }
  }
  return texts;
}

function rustLibraries() {
  const found = new Map();
  for (const target of TARGETS) {
    const { packages, resolve } = JSON.parse(
      execFileSync(
        'cargo',
        ['metadata', '--locked', '--format-version', '1', '--filter-platform', target],
        { cwd: 'desktop/src-tauri', maxBuffer: MAX_BUFFER, stdio: ['ignore', 'pipe', 'inherit'] },
      ),
    );
    const byId = new Map(packages.map((it) => [it.id, it]));
    const nodes = new Map(resolve.nodes.map((it) => [it.id, it]));
    // Only what is linked in: libraries for the build and for the tests do not reach the listener.
    const waiting = [resolve.root];
    const seen = new Set(waiting);
    while (waiting.length > 0) {
      const id = waiting.pop();
      const { name, version, license, repository, manifest_path } = byId.get(id);
      if (id !== resolve.root) {
        found.set(id, { name, version, license, link: repository, folder: dirname(manifest_path) });
      }
      for (const dep of nodes.get(id).deps) {
        if (seen.has(dep.pkg) || !dep.dep_kinds.some((it) => it.kind === null)) continue;
        seen.add(dep.pkg);
        waiting.push(dep.pkg);
      }
    }
  }
  return [...found.values()];
}

function webLibraries() {
  // pnpm is a .cmd file on Windows, which only a shell can start.
  const [{ dependencies }] = JSON.parse(
    execSync('pnpm list --prod --depth Infinity --json', { cwd: 'desktop', maxBuffer: MAX_BUFFER }),
  );
  const found = new Map();
  const add = (tree) => {
    for (const [name, { path, dependencies: own = {} }] of Object.entries(tree)) {
      if (BUILD_ONLY.has(name) || name.startsWith('@types/') || found.has(path)) continue;
      const about = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
      const { version, license, homepage, repository } = about;
      const link = homepage ?? repository?.url ?? repository;
      found.set(path, { name, version, license, link, folder: path });
      add(own);
    }
  };
  add(dependencies);
  return [...found.values()];
}

/** "Copyright 2020 Name", but not "COPYRIGHT HOLDERS BE LIABLE" in the middle of a license. */
const AUTHOR = /^\s*(([Cc]opyright|COPYRIGHT)\s+(\([Cc]\)|©|\d{4}|[A-Z][a-z])|\([Cc]\)\s|©)/;
const TERMS = /permission|permitted|licensed|redistribut|provided/i;
const tidy = (text) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();
/** The same license comes with other line breaks: only its words count. */
const wordsOf = (text) =>
  text
    .toLowerCase()
    .replace(/https:/g, 'http:')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The advice at the end of the Apache license, where some libraries write their author. */
const APACHE_ADVICE = /^appendix how to apply the apache license .* limitations under the license$/;

/** A text without its authors, so that the same license of many libraries is printed once. */
function splitAuthors(text) {
  const [terms, advice] = text.split(/^\s*END OF TERMS AND CONDITIONS\s*$/m);
  if (advice !== undefined && (advice.trim() === '' || APACHE_ADVICE.test(wordsOf(advice)))) {
    const authors = advice.split('\n').filter((line) => AUTHOR.test(line) && !/[[{]/.test(line));
    return { body: tidy(terms), authors };
  }
  // Whole paragraphs, so that nothing is torn: a list of authors may take several lines.
  const parts = text.split(/\n\n+/);
  const isAuthors = (part) => AUTHOR.test(part) && !TERMS.test(part);
  // Long texts name authors of single files; only the short ones begin with the author of them all.
  if (text.split('\n').length >= 60) return { body: text, authors: [] };
  return {
    body: tidy(parts.filter((part) => !isAuthors(part)).join('\n\n')),
    authors: parts.filter(isAuthors),
  };
}

/** Every text once, with the lines about the authors of all libraries that use it. */
function groupTexts(libraries) {
  const groups = new Map();
  for (const library of libraries) {
    for (const text of licenseTexts(library.folder).map(tidy)) {
      if (!text) continue;
      const { body, authors } = splitAuthors(text);
      const key = wordsOf(body);
      const group = groups.get(key) ?? { body, authors: new Set(), names: new Set() };
      for (const author of authors) group.authors.add(author.trim());
      group.names.add(library.name);
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.names.size - a.names.size || (a.body < b.body ? -1 : 1),
  );
}

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const table = (libraries) =>
  [
    '| Library | Version | License |',
    '| --- | --- | --- |',
    ...libraries
      .sort((a, b) => byName(a, b) || a.version.localeCompare(b.version))
      .map(({ name, version, license, link }) => {
        const url = link?.replace(/^git\+/, '').replace(/\.git$/, '');
        const title = url?.startsWith('http') ? `[${name}](${url})` : name;
        return `| ${title} | ${version} | ${license ?? 'see the text below'} |`;
      }),
  ].join('\n');

const rust = rustLibraries();
const web = webLibraries();
const all = [...rust, ...web];
const groups = groupTexts(all);
const covered = new Set(groups.flatMap((group) => [...group.names]));
const bare = [...new Set(all.map((it) => it.name))].filter((name) => !covered.has(name)).sort();

const parts = [
  '# Licenses of the libraries',
  '',
  'SoundCloud Mod itself is under [GPL-3.0](../LICENSE) or later. Whose code, fonts and models are inside besides the',
  'libraries is told in [NOTICE.md](../NOTICE.md). This file is made by `node scripts/licenses.mjs`; do not edit it by hand.',
  '',
  `## Native part (${rust.length})`,
  '',
  'For Windows, macOS and Linux together: one system gets a part of them.',
  '',
  table(rust),
  '',
  `## Window (${web.length})`,
  '',
  table(web),
  '',
];
if (bare.length > 0) {
  parts.push(
    '## Without a text of their own',
    '',
    'These packages name their license, but do not carry its text:',
    '',
    `${bare.map((name) => `\`${name}\``).join(', ')}.`,
    '',
  );
}
parts.push('## Texts', '');
groups.forEach((group, i) => {
  const authors = [...group.authors].sort();
  parts.push(
    `<details><summary>${i + 1}. ${[...group.names].sort().join(', ')}</summary>`,
    '',
    '````text',
    ...authors,
    ...(authors.length > 0 ? [''] : []),
    group.body,
    '````',
    '',
    '</details>',
    '',
  );
});
writeFileSync(OUT, `${parts.join('\n').trim()}\n`);
console.log(`${rust.length} + ${web.length} libraries, ${groups.length} texts, ${bare.length} without`);
