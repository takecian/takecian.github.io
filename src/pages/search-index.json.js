import { entries, renderEntry } from '../lib/legacy-content.mjs';
import { plainText } from '../lib/metadata.mjs';
import { explorerIndex } from '../lib/home-explorer.mjs';

export const prerender = true;

export function GET() {
  return Response.json(explorerIndex(entries, (entry) =>
    plainText(renderEntry(entry).replace(/<\/(?:p|li|h[1-6]|div|tr)>|<br\b[^>]*>/gi, '$& '))));
}
