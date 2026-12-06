import fs from 'node:fs';
import MarkdownIt from 'markdown-it';
import locations from '../data/ramen-shops.json' with { type: 'json' };

const markdown = new MarkdownIt();

// Use the existing headings, photos, captions and fallback links as the single
// editorial source. Fall back to normal Markdown if its structure changes.
export function ramenNotebook(body) {
  const intro = [];
  const shops = [];
  const sections = [];
  let section;
  let shop;
  let caption;
  const tokens = markdown.parse(body, {});
  for (const [i, token] of tokens.entries()) {
    if (token.type !== 'inline') {
      if (!['paragraph_open', 'paragraph_close', 'heading_open', 'heading_close'].includes(token.type)) return null;
      continue;
    }
    const previous = tokens[i - 1];
    if (previous?.tag === 'h2') {
      section = { name: token.content, shops: [] };
      sections.push(section);
      shop = undefined;
      caption = undefined;
    } else if (previous?.tag === 'h3' && section) {
      const location = Object.hasOwn(locations, token.content) ? locations[token.content] : {};
      shop = { name: token.content, photos: [], ...location };
      shops.push(shop);
      section.shops.push(shop);
      caption = undefined;
    } else if (previous?.tag === 'h4' && shop) {
      caption = token.content;
    } else if (!shop) {
      intro.push(token.content);
    } else if (token.children.length === 1 && token.children[0].type === 'image') {
      const image = token.children[0];
      const path = image.attrGet('src');
      const name = path?.match(/^\/images\/ramen\/([^/]+)\.jpeg$/)?.[1];
      let thumbnail;
      if (name) {
        const decoded = decodeURIComponent(name);
        if (!decoded.includes('/') && fs.existsSync('static/images/ramen/thumbs/' + decoded + '.jpg')) {
          thumbnail = '/images/ramen/thumbs/' + name + '.jpg';
        }
      }
      if (!thumbnail) return null;
      shop.photos.push({ src: thumbnail, alt: image.content, caption });
      caption = undefined;
    } else if (token.children.length === 3 && token.children[0]?.type === 'link_open' && token.children.at(-1)?.type === 'link_close') {
      const href = token.children[0].attrGet('href');
      if (href?.startsWith('https://tabelog.com/')) shop.tabelog = href;
      else if (href?.startsWith('https://www.google.com/maps/')) shop.maps ??= href;
      else return null;
    } else {
      return null;
    }
  }
  return shops.length && shops.every((place) => place.photos.length) ? { intro: intro.join(' '), shops, sections } : null;
}
