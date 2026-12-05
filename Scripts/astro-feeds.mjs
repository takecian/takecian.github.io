import fs from 'node:fs';
import { allEntries, entries, posts, renderEntry, routeFile, xml } from '../src/lib/legacy-content.mjs';

const site = new URL('https://takecian.github.io');
const absolute = (pathname) => new URL(pathname,site).href;
const tag = (fragment, name) => fragment.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>'))?.[1].trim() ?? '';
const excluded = new Set(allEntries.filter((entry)=>entry.excluded).map((entry)=>absolute(entry.url)));
function newItem(entry) {
  const url = xml(absolute(entry.url));
  return '<item><title>'+xml(entry.title)+'</title><link>'+url+'</link><guid>'+url+'</guid>'+
    (entry.date?'<pubDate>'+new Date(entry.date).toUTCString()+'</pubDate>':'')+
    '<description>'+xml(renderEntry(entry))+'</description></item>';
}
for (const [file, next] of [['index.xml',entries],['posts/index.xml',posts]]) {
  const output = 'dist/'+file;
  const legacy = fs.readFileSync(output,'utf8');
  const current = new Map(next.map((entry)=>[absolute(entry.url),entry]));
  const items = new Map();
  for(const row of legacy.match(/<item\b[^>]*>[\s\S]*?<\/item>/g) ?? []) {
    const guid = tag(row,'guid');
    const url = tag(row,'link');
    const entry = current.get(url);
    if(!guid || excluded.has(url)) continue;
    // Keep Hugo's existing identifiers, including the original GUID attribute and spelling.
    const guidTag = row.match(/<guid\b[^>]*>[\s\S]*?<\/guid>/)?.[0];
    const content = entry ? newItem(entry).replace(/<guid>[\s\S]*?<\/guid>/,()=>guidTag) : row;
    items.set(url,{ content, time:Date.parse(tag(row,'pubDate'))||0 });
  }
  for(const [url,entry] of current) if(!items.has(url)) items.set(url,{content:newItem(entry),time:Date.parse(entry.date)||0});
  const sorted=[...items.values()].sort((a,b)=>b.time-a.time).map((row)=>row.content).join('\n');
  if(!legacy.includes('</channel>') || !sorted) throw Error('RSS baseline invalid: '+file);
  const feedDate = Math.max(...[...items.values()].map((entry)=>entry.time));
  const envelope = legacy.replace('<generator>Hugo</generator>','<generator>Astro</generator>')
    .replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/, () => '<lastBuildDate>'+new Date(feedDate).toUTCString()+'</lastBuildDate>');
  fs.writeFileSync(output,envelope.replace(/<item\b[^>]*>[\s\S]*?<\/item>/g,'').replace('</channel>',()=>sorted+'\n</channel>'));
}
const sitemap = fs.readFileSync('dist/sitemap.xml','utf8');
const original = (sitemap.match(/<loc>[\s\S]*?<\/loc>/g)??[]).map((s)=>tag(s,'loc'));
const urls = new Set([...original, ...entries.map((e)=>absolute(e.url))]);
const valid = [...urls].filter((url)=> {
  const parsed = new URL(url);
  return parsed.origin===site.origin && !excluded.has(url) && fs.existsSync('dist/'+routeFile(decodeURIComponent(parsed.pathname)));
});
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n'+
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+valid.map((url)=>'<url><loc>'+xml(url)+'</loc></url>').join('\n')+'\n</urlset>\n');
