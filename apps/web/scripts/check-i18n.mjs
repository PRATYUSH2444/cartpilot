import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LANGUAGE_CODES } from '../../../packages/shared/src/languages.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');
const LOCALES_DIR = path.join(WEB_ROOT, 'src', 'i18n', 'locales');
const SRC_DIR = path.join(WEB_ROOT, 'src');

function flattenObject(obj, prefix = '', out = {}) {
  for (const [key, val] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      flattenObject(val, fullKey, out);
    } else {
      out[fullKey] = val;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const matches = String(str).match(/\{\{\s*[^}]+\s*\}\}/g) || [];
  return matches.map((m) => m.replace(/\s+/g, '')).sort();
}

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(fullPath);
    }
  }
  return out;
}

const errors = [];

// 1. Validate all supported languages and namespace files against English reference
const baseLocale = 'en';
const baseDir = path.join(LOCALES_DIR, baseLocale);
if (!fs.existsSync(baseDir)) {
  errors.push(`Missing base locale directory: ${baseDir}`);
} else {
  const namespaces = fs.readdirSync(baseDir).filter((f) => f.endsWith('.json'));
  for (const lang of SUPPORTED_LANGUAGE_CODES) {
    const langDir = path.join(LOCALES_DIR, lang);
    if (!fs.existsSync(langDir)) {
      errors.push(`Missing locale directory for supported language '${lang}': ${langDir}`);
      continue;
    }

    const langFiles = fs.readdirSync(langDir).filter((f) => f.endsWith('.json'));
    for (const extra of langFiles) {
      if (!namespaces.includes(extra)) {
        errors.push(`Extra namespace '${lang}/${extra}' not present in '${baseLocale}/'`);
      }
    }

    for (const ns of namespaces) {
      const targetFile = path.join(langDir, ns);
      if (!fs.existsSync(targetFile)) {
        errors.push(`Missing translation file: ${lang}/${ns}`);
        continue;
      }

      let baseJson;
      let targetJson;
      try {
        baseJson = JSON.parse(fs.readFileSync(path.join(baseDir, ns), 'utf8'));
      } catch (err) {
        errors.push(`Invalid JSON in ${baseLocale}/${ns}: ${err.message}`);
        continue;
      }
      try {
        targetJson = JSON.parse(fs.readFileSync(targetFile, 'utf8'));
      } catch (err) {
        errors.push(`Invalid JSON in ${lang}/${ns}: ${err.message}`);
        continue;
      }

      const baseFlat = flattenObject(baseJson);
      const targetFlat = flattenObject(targetJson);

      for (const key of Object.keys(baseFlat)) {
        if (!(key in targetFlat)) {
          errors.push(`Missing key in ${lang}/${ns}: "${key}"`);
          continue;
        }
        const val = targetFlat[key];
        if (typeof val !== 'string' || val.trim().length === 0) {
          errors.push(`Empty or non-string translation in ${lang}/${ns}: "${key}"`);
          continue;
        }
        const expectedVars = extractPlaceholders(baseFlat[key]);
        const actualVars = extractPlaceholders(val);
        if (JSON.stringify(expectedVars) !== JSON.stringify(actualVars)) {
          errors.push(
            `Placeholder mismatch in ${lang}/${ns} key "${key}": expected ${JSON.stringify(expectedVars)}, got ${JSON.stringify(actualVars)}`
          );
        }
      }

      for (const extraKey of Object.keys(targetFlat)) {
        if (!(extraKey in baseFlat)) {
          errors.push(`Extra orphan key in ${lang}/${ns}: "${extraKey}"`);
        }
      }
    }
  }
}

// 2. Enforce zero raw .toLocale* calls outside centralized formatters & tests
const ALLOWED_LOCALE_FILES = new Set([
  path.normalize(path.join(SRC_DIR, 'utils', 'shopperDisplay.ts')),
  path.normalize(path.join(SRC_DIR, 'hooks', 'useLiveClock.ts')),
]);

const codeFiles = walkFiles(SRC_DIR, ['.ts', '.tsx']).filter((filePath) => {
  const norm = path.normalize(filePath);
  if (ALLOWED_LOCALE_FILES.has(norm)) return false;
  if (norm.includes(`${path.sep}i18n${path.sep}`)) return false;
  if (norm.includes(`${path.sep}test${path.sep}`) || /\.test\.(ts|tsx)$/.test(norm)) return false;
  return true;
});

const RAW_LOCALE_RE = /\.toLocale(?:Date|Time)?String\s*\(/;
for (const filePath of codeFiles) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (RAW_LOCALE_RE.test(line)) {
      errors.push(
        `Raw .toLocale* call in ${path.relative(WEB_ROOT, filePath)}:${idx + 1} — use formatLocale*/formatRupees* helper instead`
      );
    }
  });
}

if (errors.length > 0) {
  console.error(`i18n verification failed with ${errors.length} issue(s):`);
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(
  `i18n:check passed (${SUPPORTED_LANGUAGE_CODES.join(', ')} locales synced, placeholder parity verified, zero raw .toLocale* calls)`
);
