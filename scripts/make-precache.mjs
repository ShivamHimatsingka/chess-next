// Writes precache.json: every static file the app needs, for the service worker.   node scripts/make-precache.mjs <siteDir>
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export function listFiles(root) {
  const files = [];
  const walk = dir => { for (const name of readdirSync(dir)) { const full = join(dir, name), info = statSync(full); if (info.isDirectory()) walk(full); else files.push(relative(root, full).split('\\').join('/')); } };
  for (const entry of ['index.html', 'styles.css', 'icon.svg', 'manifest.webmanifest', 'js', 'vendor']) { try { const full = join(root, entry); if (statSync(full).isDirectory()) walk(full); else files.push(entry); } catch { /* optional */ } }
  return files.filter(file => !file.endsWith('.md') && !file.endsWith('.txt')).sort();
}

if (process.argv[1]?.endsWith('make-precache.mjs')) {
  const root = process.argv[2] || '.';
  writeFileSync(join(root, 'precache.json'), JSON.stringify({ files: listFiles(root) }));
  console.log(`precache.json: ${listFiles(root).length} files`);
}
