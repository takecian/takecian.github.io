// Copy already-published assets in the scratch checkout only. Never builds or pushes Hugo.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { publishedBaseline, isRelease } from '../src/lib/pages-release.mjs';
import { allEntries, sectionEntries, pageCount, routeFile } from '../src/lib/legacy-content.mjs';

const target = '.astro-assets';
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target);
if (fs.existsSync('static')) fs.cpSync('static', target, { recursive: true });
const baseline = process.env.ASTRO_PAGES_BASELINE || publishedBaseline;
try {
  execFileSync('git',['rev-parse','--verify',baseline+'^{commit}'],{ stdio:'ignore' });
} catch {
  throw new Error('Published baseline missing. Fetch the history of master first (see ASTRO-PREVIEW.md).');
}
const baselineFiles = execFileSync('git',['ls-tree','-rz','--name-only',baseline],{encoding:'utf8'}).split('\0').filter(Boolean);
const old = fs.mkdtempSync(path.resolve('.astro-assets/../.astro-baseline-'));
try {
  const archive = path.join(old,'published.tar');
  execFileSync('git',['archive','--format=tar','-o',archive,baseline]);
  execFileSync('tar',['-xf',archive,'-C',old]);
  for (const relative of baselineFiles) {
    // Do not expose repository metadata, unrelated hidden files or symlinks.
    if (relative.split('/').some((part)=>part.startsWith('.') || part === 'private-local')) continue;
    const from = path.join(old,relative);
    const to = path.join(target,relative);
    if (!fs.lstatSync(from).isFile() || fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to),{recursive:true});
    fs.copyFileSync(from,to);
  }
} finally {
  fs.rmSync(old,{recursive:true,force:true});
}
const replaced = [
  'index.html','404.html',
  ...sectionEntries.map(([key])=>routeFile('/'+key+'/')),
  ...Array.from({length:pageCount},(_,k)=>[routeFile('/page/'+(k+1)+'/'),routeFile('/posts/page/'+(k+1)+'/')]).flat(),
  ...allEntries.map((entry) => routeFile(entry.url)),
  ...allEntries.filter((entry) => entry.excluded).map((entry) => path.join('public',routeFile(entry.url))),
];
for (const file of replaced) fs.rmSync(path.join(target,file),{force:true});
// XML feeds and sitemap are patched against the last Hugo build after Astro has emitted HTML.
fs.writeFileSync(path.join(target, 'robots.txt'), isRelease
  ? 'User-agent: *\nAllow: /\nSitemap: https://takecian.github.io/sitemap.xml\n'
  : 'User-agent: *\nDisallow: /\n');
fs.writeFileSync(path.join(target,'.nojekyll'), '');
