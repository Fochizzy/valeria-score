import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mib = (bytes) => (bytes / (1024 * 1024)).toFixed(2);

// Do not follow links or junctions into another checkout or an external cache.
export function collectFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  const initial = fs.lstatSync(directory);
  if (!initial.isDirectory() || initial.isSymbolicLink()) return [];
  const files = [];
  const pending = [directory];
  while (pending.length) {
    const current = pending.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const filename = path.join(current, entry.name);
      if (entry.isDirectory()) pending.push(filename);
      else if (entry.isFile()) files.push({ filename, bytes: fs.statSync(filename).size });
    }
  }
  return files;
}

function total(files) {
  return files.reduce((sum, file) => sum + file.bytes, 0);
}

function displayFolder(label, files) {
  return { Folder: label, 'MiB': mib(total(files)), Files: files.length };
}

function reportExport(projectRoot) {
  const dist = path.join(projectRoot, 'dist');
  if (!fs.existsSync(dist)) throw new Error('No dist/ directory. Run an Expo web export first.');
  const files = collectFiles(dist);
  const groups = new Map();
  for (const file of files) {
    const extension = path.extname(file.filename).toLowerCase() || '(none)';
    const group = groups.get(extension) ?? [];
    group.push(file);
    groups.set(extension, group);
  }
  console.log(`Export folder: ${mib(total(files))} MiB in ${files.length} files (filesystem size; may include multiple platforms and source maps)`);
  console.table([...groups.entries()]
    .sort((a, b) => total(b[1]) - total(a[1]))
    .map(([extension, group]) => displayFolder(extension, group)));
  console.log('Largest export files:');
  console.table(files.sort((a, b) => b.bytes - a.bytes).slice(0, 10)
    .map(({ filename, bytes }) => ({ File: path.relative(projectRoot, filename), MiB: mib(bytes) })));
}

// This is a triage signal, not an unused-dependency verdict: Expo config
// plugins, native modules and peer/transitive requirements can be implicit.
export function dependencyReferences(dependencies, sources) {
  return dependencies.map((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`["']${escaped}(?:/[^"']*)?["']`);
    return { Dependency: name, 'Direct reference files': sources.filter((source) => pattern.test(source)).length };
  }).sort((a, b) => a['Direct reference files'] - b['Direct reference files']);
}

function reportProject(projectRoot) {
  const folders = ['node_modules', 'dist', 'assets', '.claude/worktrees', '.superpowers', '.expo'];
  console.table(folders.map((folder) => displayFolder(folder, collectFiles(path.join(projectRoot, folder)))));
  const assets = collectFiles(path.join(projectRoot, 'assets'));
  console.log('Largest assets:');
  console.table(assets.sort((a, b) => b.bytes - a.bytes).slice(0, 10)
    .map(({ filename, bytes }) => ({ File: path.relative(projectRoot, filename), MiB: mib(bytes) })));

  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
  const sourceDirs = ['app', 'components', 'lib', 'constants', 'data', 'scripts', 'supabase'];
  const configs = ['app.json', 'babel.config.js', 'metro.config.js', 'eslint.config.js', 'index.js'];
  const sourceFiles = sourceDirs.flatMap((folder) => collectFiles(path.join(projectRoot, folder)))
    .map(({ filename }) => filename)
    .filter((filename) => /\.(?:[cm]?[jt]sx?|json)$/.test(filename))
    .filter((filename) => filename !== fileURLToPath(import.meta.url))
    .filter((filename) => !filename.endsWith(`${path.sep}bloat-audit.test.js`));
  sourceFiles.push(...configs.map((filename) => path.join(projectRoot, filename)).filter(fs.existsSync));
  const sources = sourceFiles.map((filename) => fs.readFileSync(filename, 'utf8'));
  console.log('Dependency reference audit (zero does NOT prove a package is unused):');
  console.table(dependencyReferences(Object.keys(manifest.dependencies ?? {}), sources));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--export-only')) reportExport(root);
  else reportProject(root);
}
