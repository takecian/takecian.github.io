// Keep the Hugo source files byte-for-byte unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import MarkdownIt from 'markdown-it';
import sanitizeHtml from 'sanitize-html';

const root = path.resolve('content');
const markdown = new MarkdownIt({ html: true, linkify: true });
export const xml = (value) => String(value).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[char]);
export const sections = {
  posts: 'Posts', work: 'Work', note: 'Notes', about: 'About', dev: 'Apps',
};
export const sectionEntries = Object.entries(sections);
export const perPage = 10;

function timestamp(value) {
  if (!value) return null;
  const text = String(value).replace(/(\d{2}:\d{2}:\d{2})\.\d+/,'$1');
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
function readEntries() {
  const now = Date.now();
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(md|html)$/.test(entry.name))
    .map((entry) => {
      const absolute = path.join(entry.parentPath, entry.name);
      const file = path.relative(root, absolute).replaceAll(path.sep, '/');
      const text = fs.readFileSync(absolute, 'utf8').replace(/^\uFEFF/, '');
      const header = text.match(/^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
      const data = header?.index === 0 ? (parse(header[1]) ?? {}) : {};
      const body = header?.index === 0 ? text.slice(header[0].length) : text;
      const slug = file.replace(/\.(md|html)$/,'').toLowerCase();
      const date = timestamp(data.date);
      // Hugo leaves drafts and future-dated posts out of normal production.
      const excluded = data.draft === true || data.draft === 'true' ||
        data.status === 'draft' || (date !== null && Date.parse(date) > now);
      return { file, slug, url: '/' + slug + '/', section: slug.split('/')[0],
        title: String(data.title || entry.name.replace(/\.(md|html)$/,'')),
        description: typeof data.description === 'string' ? data.description : '',
        summary: typeof data.summary === 'string' ? data.summary : '',
        image: typeof data.image === 'string' ? data.image : '',
        imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : '',
        date, body, excluded, isMarkdown: entry.name.endsWith('.md') };
    })
    .sort((a,b) => (b.date || '').localeCompare(a.date || '') || a.file.localeCompare(b.file, 'ja'));
}

export const allEntries = readEntries();
export const entries = allEntries.filter((entry) => !entry.excluded);
export const posts = entries.filter((entry) => entry.section === 'posts');
export const pageCount = Math.ceil(posts.length / perPage);
const files = new Map(entries.map((entry) => [entry.file, entry]));

export function formatDate(date) {
  return date && new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo', year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(date));
}
function publicImage(value) {
  const text = value || '';
  return /^(?:\/(?!\/)|https?:\/\/)/i.test(text) ? xml(text) : '';
}
function translateShortcodes(body, file, issues) {
  return body.replace(/\{\{[<%]\s*([a-z]+)\s*([^}]*?)[>%]\}\}/gi,(raw, kind, args) => {
    const params = Object.fromEntries([...args.matchAll(/(\w+)\s*=\s*["']([^"']*)["']/g)].map(([,key,value]) => [key,value]));
    const positional = args.trim().replace(/^["']|["']$/g, '');
    if (kind === 'ref' || kind === 'relref') {
      const [target, fragment] = positional.split('#');
      const expected = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      const found = files.get(expected);
      if (found) return found.url + (fragment ? '#' + encodeURIComponent(fragment) : '');
    }
    if (kind === 'figure') {
      const src = publicImage(params.src);
      if (src) {
        const width = /^\d{1,4}$/.test(params.width ?? '') ? ` width="${params.width}"` : '';
        const figureClass = /^\d{1,2}%$/.test(params.width ?? '') ? ` class="figure-${params.width.slice(0,-1)}"` : '';
        return `\n\n<figure${figureClass}><img src="${src}" alt="${xml(params.alt || params.title || '')}"${width} loading="lazy" decoding="async">${params.title ? '<figcaption>'+xml(params.title)+'</figcaption>' : ''}</figure>\n\n`;
      }
    }
    const socialLink = (url, label) => `\n\n<p class="external-content"><a href="${url}">${label}で見る ↗</a></p>\n\n`;
    if (kind === 'youtube' && /^[\w-]{11}$/.test(positional))
      return socialLink('https://www.youtube.com/watch?v=' + positional, 'YouTube');
    if (kind === 'instagram' && /^[\w-]+$/.test(positional))
      return socialLink('https://www.instagram.com/p/' + positional + '/', 'Instagram');
    if (kind === 'x' || kind === 'tweet') {
      const id = params.id ?? positional;
      const user = params.user;
      if (/^[0-9]{1,20}$/.test(id) && (user === undefined || /^\w{1,30}$/.test(user))) {
        return socialLink(user ? `https://x.com/${user}/status/${id}` : `https://x.com/i/web/status/${id}`, 'X');
      }
    }
    issues.push({ file, kind });
    return raw;
  });
}
export function xPostId(href) {
  if (typeof href !== 'string') return undefined;
  try {
    const url = new URL(href, 'https://takecian.github.io');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
        !/^(?:(?:www|mobile)\.)?(?:x|twitter)\.com$/.test(url.hostname)) return undefined;
    return url.pathname.match(/^\/(?:[A-Za-z0-9_]{1,30}\/status(?:es)?|i\/web\/status)\/([0-9]{1,20})(?:\/(?:photo|video)\/[1-9][0-9]*)?\/?$/)?.[1];
  } catch {
    return undefined;
  }
}

export function youtubeVideo(href) {
  if (typeof href !== 'string') return undefined;
  try {
    const url = new URL(href, 'https://takecian.github.io');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return undefined;
    const path = url.pathname;
    let id;
    if (/^(?:www\.)?youtu\.be$/.test(url.hostname)) id = path.match(/^\/([^/]+)\/?$/)?.[1];
    else if (/^(?:(?:www|m|music)\.)?youtube\.com$|^(?:www\.)?youtube-nocookie\.com$/.test(url.hostname)) {
      id = path === '/watch' ? url.searchParams.get('v') :
        path.match(/^\/(?:shorts|live|embed|v)\/([^/]+)\/?$/)?.[1];
    }
    if (!/^[\w-]{11}$/.test(id ?? '')) return undefined;
    const time = url.searchParams.get('start') ?? url.searchParams.get('t') ??
      new URLSearchParams(url.hash.slice(1)).get('t') ?? '';
    const units = time.match(/^(?:(\d{1,6})h)?(?:(\d{1,6})m)?(?:(\d{1,6})s)?$/i);
    const start = /^\d{1,9}$/.test(time) ? Number(time) :
      units ? Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0) : 0;
    return { id, start };
  } catch {
    return undefined;
  }
}

export function renderEntry(entry, issues = []) {
  const replaced = translateShortcodes(entry.body, entry.file, issues);
  // WordPress exports include plain video URLs in their own HTML paragraphs.
  const html = entry.isMarkdown ? markdown.render(replaced) :
    replaced.replace(/(<p\b[^>]*>|<br\s*\/?>)(\s*)(https?:\/\/[^\s<>"']+)(\s*)(?=<\/p>|<br\s*\/?>)/gi, (raw, tag, before, href, after) => {
      const url = href.replace(/&amp;/gi, '&');
      return youtubeVideo(url) ? `${tag}${before}<a href="${xml(url)}">${xml(url)}</a>${after}` : raw;
    });
  return sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags,'img','video','figure','figcaption','hr','s','del','details','summary','time','picture','source','kbd','mark','sup','sub'],
    allowedAttributes: {
      '*': ['class','id','title'],
      a: ['href','name','target','rel','data-x-post-id','data-youtube-id','data-youtube-start'], img: ['src','srcset','alt','width','height','loading','decoding'],
      video: ['src','controls','playsinline','preload','width','height','poster'],
      source: ['srcset','media','type'], time: ['datetime'], ol: ['start'],
      td: ['colspan','rowspan'], th: ['colspan','rowspan','scope'],
    },
    transformTags: {
      a: (tagName, attribs) => {
        for (const name of ['data-x-post-id', 'data-youtube-id', 'data-youtube-start']) delete attribs[name];
        const safeRel = (attribs.rel || '').toLowerCase().split(/\s+/).filter((t) => ['nofollow', 'sponsored', 'noopener', 'noreferrer', 'ugc'].includes(t));
        if (attribs.target === '_blank') {
          attribs.rel = [...new Set([...safeRel, 'noopener'])].join(' ');
        } else {
          delete attribs.target;
          if (safeRel.length) attribs.rel = [...new Set(safeRel)].join(' ');
          else delete attribs.rel;
        }
        const id = xPostId(attribs.href);
        if (id) attribs['data-x-post-id'] = id;
        const video = youtubeVideo(attribs.href);
        if (video) {
          attribs['data-youtube-id'] = video.id;
          if (video.start) attribs['data-youtube-start'] = String(video.start);
        }
        return { tagName, attribs };
      },
    },
    allowedSchemes: ['http','https','mailto','tel'],
  });
}
export function routeFile(url) {
  const trimmed = url.replace(/^\/+|\/+$/g,'');
  return trimmed ? path.join(trimmed,'index.html') : 'index.html';
}
