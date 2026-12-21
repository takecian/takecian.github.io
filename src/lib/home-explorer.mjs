export const explorerSections = { posts: '日記', work: 'Work', note: 'Note' };

export function explorerIndex(entries, bodyText = () => '') {
  return entries
    .filter(({ section, slug, excluded }) =>
      !excluded && (section === 'dev' || Object.hasOwn(explorerSections, section)) &&
      !/(?:^|[-_/])(?:privacy(?:[-_]?policy)?|support)$/i.test(slug))
    .map((entry) => ({ section: entry.section === 'dev' ? 'work' : entry.section, title: entry.title, url: entry.url, body: bodyText(entry) }));
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ぁ-ゖ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) + 0x60));
}

function queryWords(query) {
  return normalize(query).trim().split(/\s+/u).filter(Boolean);
}

export function filterExplorer(entries, section, query) {
  const words = queryWords(query);
  const titleMatches = [];
  const bodyMatches = [];
  for (const entry of entries) {
    if (section !== 'all' && section !== entry.section) continue;
    const title = normalize(entry.title);
    if (words.every((word) => title.includes(word))) {
      titleMatches.push(entry);
    } else {
      const body = normalize(entry.body ?? '');
      if (words.every((word) => title.includes(word) || body.includes(word))) bodyMatches.push(entry);
    }
  }
  return [...titleMatches, ...bodyMatches];
}

export function explorerSnippet(body, query) {
  if (!query.trim() || !body) return '';
  const words = queryWords(query);
  const normalized = normalize(body);
  const first = words.map((word) => normalized.indexOf(word)).filter((index) => index >= 0);
  if (!first.length) return '';
  // Use the normalized offset only when it still aligns with the original text.
  const start = normalized.length === body.length ? Math.max(0, Math.min(...first) - 30) : 0;
  const text = body.slice(start, start + 105).trim();
  return (start ? '…' : '') + text + (start + 105 < body.length ? '…' : '');
}
