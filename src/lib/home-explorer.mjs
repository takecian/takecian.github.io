export const explorerSections = { posts: '日記', work: 'Work', note: 'Note' };

export function explorerIndex(entries) {
  return entries
    .filter(({ section, slug, excluded }) =>
      !excluded && (section === 'dev' || Object.hasOwn(explorerSections, section)) &&
      !/(?:^|[-_/])(?:privacy(?:[-_]?policy)?|support)$/i.test(slug))
    .map(({ section, title, url }) => ({ section: section === 'dev' ? 'work' : section, title, url }));
}

function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ぁ-ゖ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) + 0x60));
}

export function filterExplorer(entries, section, query) {
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean);
  return entries.filter((entry) =>
    (section === 'all' || section === entry.section) &&
    words.every((word) => normalize(entry.title).includes(word)));
}
