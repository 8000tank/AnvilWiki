import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Private, in-memory input identity. No .env values or fingerprints are emitted.
export function captureInputs(root = process.cwd()) {
  const files = new Map();
  function visit(name) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) return;
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) throw Error('Unexpected input symlink: ' + name);
    if (stat.isDirectory()) {
      for (const item of fs.readdirSync(file)) {
        if (item !== '__pycache__') visit(path.join(name, item));
      }
    } else if (stat.isFile()) {
      files.set(name, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    } else throw Error('Unsupported input: ' + name);
  }
  for (const dir of ['src', 'scripts', 'public', 'tests', '.github/actions']) visit(dir);
  for (const name of fs.readdirSync(root)) {
    if (/^(?:\.env(?:\..*)?|\.nvmrc|\.npmrc|.*\.(?:[cm]?js|ts|json|toml|yaml|yml))$/.test(name)) visit(name);
  }
  return files;
}

export function assertUnchanged(before, root) {
  const after = captureInputs(root);
  for (const file of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(file) !== after.get(file)) throw Error('Build inputs changed: ' + file);
  }
}
