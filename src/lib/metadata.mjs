import sanitizeHtml from 'sanitize-html';

export const siteDescription = 'takecianの日記・個人開発メモ。日々の記録、アプリ開発、訪れたお店をまとめています。';
export const defaultImage = '/images/og-default.png';

export function plainText(html) {
  return sanitizeHtml(String(html ?? ''), { allowedTags: [], allowedAttributes: {} })
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, (entity) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[entity])
    .replace(/\s+/g, ' ').trim();
}

export function entryMetadata(entry, html) {
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(([, paragraph]) => plainText(paragraph))
    .filter((text) => text && !/^https?:\/\//.test(text));
  const text = plainText(entry.description || entry.summary) || paragraphs.join(' ') || `${entry.title}。${siteDescription}`;
  const description = Array.from(text).length > 140 ? Array.from(text).slice(0, 139).join('') + '…' : text;
  // Keep sharing images explicit: embedded third-party images may be tracking pixels.
  return { description, image: entry.image || defaultImage, imageAlt: entry.imageAlt || (entry.image ? entry.title : 'takecian · Diary — tのロゴ') };
}

export function imageUrl(image, site) {
  try {
    const url = new URL(image, site);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : new URL(defaultImage, site).href;
  } catch {
    return new URL(defaultImage, site).href;
  }
}
