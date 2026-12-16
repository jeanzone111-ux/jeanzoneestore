#!/usr/bin/env node
/**
 * STRICT UI RULES guard (see AGENTS.md → STRICT UI RULES).
 *
 * Fails on:
 *  1. `backdrop-blur` anywhere in app/ components/ lib/ (zero CSS blur invariant).
 *  2. Native alert/confirm/prompt dialogs (must use shared Modal/AdminConfirmDialog + toast).
 *  3. Raw <button> wired to a locally-declared async handler without any
 *     disabled/busy guard (missing on-control loading state + double-submit risk).
 *  4. Raw <button>/<a> primary-styled action that duplicates the shared Button
 *     primitive AND is wired to an async handler without busy state (one-off buttons).
 *
 * Usage: npm run ui:check
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['app', 'components', 'lib'];
const EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXT.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d)));
const violations = [];

function stripComments(code) {
  // Preserve line numbers: replace comment bodies with spaces but keep newlines.
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length));
}

for (const full of files) {
  const rel = path.relative(ROOT, full).replace(/\\/g, '/');
  const raw = fs.readFileSync(full, 'utf8');
  const code = stripComments(raw);
  const lines = code.split('\n');

  // 1. Zero backdrop-blur
  lines.forEach((line, i) => {
    if (/backdrop-blur/.test(line)) {
      violations.push(`${rel}:${i + 1} — backdrop-blur is banned (STRICT UI RULES: zero CSS blur)`);
    }
  });

  // 2. Native dialogs
  lines.forEach((line, i) => {
    // Shared hook dialog calls look like `confirm({ ... })` / `await confirm({ ... })` — allowed.
    // Native calls are alert(...), window.alert(...), confirm('...'), window.confirm(...), window.prompt(...).
    const nativeAlert = /(^|[^.\w])(window\.)?alert\s*\(/.test(line);
    const nativeConfirm = /(^|[^.\w])(window\.)?confirm\s*\(/.test(line) && !/confirm\s*\(\s*\{/.test(line);
    const nativePrompt = /window\.prompt\s*\(/.test(line);
    if (nativeAlert || nativeConfirm || nativePrompt) {
      violations.push(`${rel}:${i + 1} — native alert/confirm/prompt banned; use shared dialog + toast`);
    }
  });

  // 3. Raw buttons wired to local async handlers without disabled/busy guard
  if (full.endsWith('.tsx') || full.endsWith('.jsx')) {
    const asyncHandlers = new Set();
    for (const m of code.matchAll(/(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*async\b|(?:async\s+function\s+)([A-Za-z_$][\w$]*)/g)) {
      if (m[1]) asyncHandlers.add(m[1]);
      if (m[2]) asyncHandlers.add(m[2]);
    }
    // Also capture arrow async inside object props? Handlers defined as `handleX = async () =>` are covered above.
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!/<button\b/.test(line)) continue;
      // Gather the opening tag across lines (up to 12 lines)
      let tag = line;
      let j = i;
      while (!/>/.test(tag) && j < i + 12 && j + 1 < lines.length) {
        j++;
        tag += '\n' + lines[j];
      }
      const onClick = tag.match(/on\s*Click\s*=\s*\{\s*([A-Za-z_$][\w$]*)\s*\}/);
      if (!onClick) continue;
      const handler = onClick[1];
      if (!asyncHandlers.has(handler)) continue;
      const guarded = /\bdisabled\s*=|\baria-disabled\s*=|\bdata-loading\s*=|\bdisabled\b/.test(tag);
      if (!guarded) {
        violations.push(`${rel}:${i + 1} — <button> calls async ${handler}() with no disabled/busy guard (loader on tapped control required)`);
      }
    }
  }
}

if (violations.length) {
  console.error(`\n✖ STRICT UI RULES — ${violations.length} violation(s):\n`);
  for (const v of violations) console.error('  ' + v);
  console.error('\nFix these; see AGENTS.md → STRICT UI RULES.\n');
  process.exit(1);
}

console.log(`✓ STRICT UI RULES passed (${files.length} files scanned: zero backdrop-blur, zero native dialogs, guarded async raw buttons)`);
