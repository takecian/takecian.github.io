import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { publishedBaseline, isRelease } from '../src/lib/pages-release.mjs';
import { allEntries, entries, renderEntry, routeFile, xPostId, youtubeVideo } from '../src/lib/legacy-content.mjs';

const read = (relative) => fs.readFileSync('dist/'+relative,'utf8');
const responses = (paths) => paths.filter((path) => !fs.existsSync('dist/'+path));

test('source files are unchanged and all public content builds at its original path', () => {
  assert.equal(execFileSync('git',['diff','--name-only','HEAD','--','content/'],{encoding:'utf8'}),'');
  assert(entries.some((entry)=>!entry.isMarkdown));
  assert.deepEqual(responses(entries.map((entry)=>routeFile(entry.url))),[]);
  const page=read('posts/2026-05-31_diary/index.html');
  assert.match(page,/2026年5月/);
  assert.match(page,/https:\/\/takecian\.github\.io\/posts\/2026-05-31_diary\//);
  if (isRelease) assert.doesNotMatch(page, /noindex,nofollow/);
  else assert.match(page,/noindex,nofollow/);
  assert.match(read('posts/2013-09-15-post-19/index.html'),/<article/);
});
test('drafts do not appear on their URLs, index, RSS or alternate old path', () => {
  const excluded=allEntries.filter((entry)=>entry.excluded);
  for (const entry of excluded) {
    const file=routeFile(entry.url);
    assert(!fs.existsSync('dist/'+file));
    assert(!fs.existsSync('dist/public/'+file));
    for (const list of ['index.html','index.xml','posts/index.html'])
      assert(!read(list).includes(entry.url));
  }
});
test('Hugo image and internal link shortcodes are handled without unfinished shortcodes', () => {
  const issues=[];
  entries.forEach((entry)=>renderEntry(entry,issues));
  assert.deepEqual(issues,[]);
  assert.match(read('posts/2022-10-21_diary/index.html'), /<figure[^>]*><img[^>]+20221021_books\.jpg/);
  assert.match(read('posts/2018-05-30-build-log/index.html'), /href="\/posts\/2018-05-27-own-keyboard\//);
});
test('all non-hidden published URLs from the baseline are retained (except explicit drafts)', () => {
  const excluded=new Set(allEntries.filter((entry)=>entry.excluded).flatMap((entry)=>[routeFile(entry.url),'public/'+routeFile(entry.url)]));
  const published=execFileSync('git',['ls-tree','-rz','--name-only',process.env.ASTRO_PAGES_BASELINE||publishedBaseline],{encoding:'utf8'}).split('\0')
    .filter((f)=>f&&!f.split('/').some((part)=>part.startsWith('.')||part==='private-local')&&!excluded.has(f));
  assert.deepEqual(responses(published),[]);
  for (const route of ['my-tv-side-control/privacy/index.html','my-tv-side-control/support/index.html','delayed-camera/privacy/index.html','my-tv-side-control/privacy/demo.mp4']) {
    const fromGit=execFileSync('git',['rev-parse',(process.env.ASTRO_PAGES_BASELINE||publishedBaseline)+':'+route],{encoding:'utf8'}).trim();
    assert.equal(execFileSync('git',['hash-object','dist/'+route],{encoding:'utf8'}).trim(),fromGit,route);
  }
  assert.match(read('index.xml'),/<rss version="2\.0"(?:\s|>)/);
});

test('main RSS endpoints do not replay existing item identifiers', () => {
  const omit=new Set(allEntries.filter((entry)=>entry.excluded).map((entry)=>'https://takecian.github.io'+entry.url));
  for (const name of ['index.xml','posts/index.xml']) {
    const legacy=execFileSync('git',['show',publishedBaseline+':'+name],{encoding:'utf8'});
    const guids=(text)=>[...text.matchAll(/<guid\b[^>]*>([^<]+)<\/guid>/g)].map((m)=>m[1]);
    const current=guids(read(name));
    assert.equal(new Set(current).size,current.length);
    for(const guid of guids(legacy)) if (!omit.has(guid)) assert(current.includes(guid),guid);
    assert(read(name).match(/<item>[\s\S]*?<description>[\s\S]*?<\/description>/));
  }
});
test('homepage stays compact and both paginated archives reach older dates', () => {
  assert.match(read('index.html'),/<h1 id="entries"[^>]*>最近の記事<\/h1>/);
  assert.doesNotMatch(read('index.html'),/日記と、|暮らしのこと、ソフトウェアのこと/);
  assert.match(read('page/2/index.html'),/href="\/page\/3\//);
  assert.match(read('posts/page/8/index.html'),/href="\/posts\/page\/7\//);
  const paged=(f)=>[...read(f).matchAll(/<a href="(\/posts\/[^/]+\/)"/g)].map((m)=>m[1]).filter(x=>/\/\d/.test(x));
  assert.equal(paged('posts/index.html').length,10);
  assert.equal(paged('posts/page/2/index.html').length,10);
  assert(paged('posts/page/2/index.html').every((url)=>!paged('posts/index.html').includes(url)));
});
test('release index policy and production sitemap are consistent', () => {
  assert.match(read('robots.txt'), isRelease ? /Allow: \// : /Disallow: \//);
  assert.equal(read('.nojekyll'),'');
  const routes=[...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m)=>new URL(m[1]).pathname);
  assert(routes.length>=100);
  assert(routes.every((url)=>fs.existsSync('dist/'+routeFile(decodeURIComponent(url)))));
  const old = execFileSync('git',['show',publishedBaseline+':sitemap.xml'],{encoding:'utf8'});
  const known = new Set(routes);
  const omitted = new Set(allEntries.filter((entry)=>entry.excluded).map((entry)=>new URL(entry.url,'https://takecian.github.io').pathname));
  for (const match of old.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const pathname = new URL(match[1]).pathname;
    if (!omitted.has(pathname)) assert(known.has(pathname),pathname);
  }
  for(const entry of allEntries.filter((entry)=>entry.excluded)) assert(!routes.includes(entry.url));
});

test('XML parser accepts both RSS documents and the sitemap', () => {
  execFileSync('python3',['-c',
    'from xml.etree import ElementTree as ET; import sys; [ET.parse(path) for path in sys.argv[1:]]',
    'dist/index.xml','dist/posts/index.xml','dist/sitemap.xml']);
});

test('X post links work in prose, bare Markdown, HTML, and Hugo shortcodes', () => {
  const source = { file: 'posts/embed.md', isMarkdown: true };
  const body = [
    'See [this post](https://x.com/example/status/123?s=20) and <https://twitter.com/example/status/456>.',
    'https://x.com/i/web/status/789',
    '<a href="https://mobile.twitter.com/example/status/901/photo/1">Original label</a>',
    '{{< tweet user="example" id="234" >}}',
    '{{< x 567 >}}',
    '[Profile](https://x.com/example) [Lookalike](https://x.com.example.org/example/status/999)',
    '<a href="https://example.org" data-x-post-id="000">Not an embed</a>',
    '    https://x.com/example/status/890',
  ].join('\n\n');
  const html = renderEntry({ ...source, body });
  assert.deepEqual([...html.matchAll(/data-x-post-id="(\d+)"/g)].map((match) => match[1]),
    ['123','456','789','901','234','567']);
  assert.match(html, /href="https:\/\/x\.com\/example\/status\/123\?s=20"[^>]*>this post<\/a>/);
  assert.match(html, />Original label<\/a>/);
  assert.doesNotMatch(html, /<script|<iframe/);
  assert.equal(xPostId('https://x.com/example/status/123/video/2#fragment'), '123');
  assert.equal(xPostId('https://x.com@example.org/example/status/123'), undefined);
  assert.equal(xPostId('https://x.com:123/example/status/123'), undefined);
  assert.equal(xPostId('https://x.com/intent/post?text=123'), undefined);
});

test('generated articles mark every existing X post and only their pages load the embed component', () => {
  const embedPage = read('posts/2020-09-12_diary/index.html');
  for (const id of ['1299268513220100096', '1302476289127796736'])
    assert.match(embedPage, new RegExp('data-x-post-id="' + id + '"'));
  assert.match(embedPage, /<script type="module"/);
  assert.doesNotMatch(read('index.html'), /data-x-post-id|ArticleEmbeds/);
  assert.doesNotMatch(read('index.xml'), /platform\.x\.com\/widgets\.js|<iframe/);
});

test('YouTube links keep video IDs and timestamps across URL forms', () => {
  const id = 'XJreRR0cC3E';
  for (const href of [
    `https://youtu.be/${id}?t=38`,
    `https://m.youtube.com/watch?v=${id}#t=38`,
    `https://www.youtube.com/shorts/${id}?t=38s`,
    `https://www.youtube.com/live/${id}?start=38`,
    `https://www.youtube-nocookie.com/embed/${id}?start=38`,
  ]) assert.deepEqual(youtubeVideo(href), { id, start: 38 });
  assert.equal(youtubeVideo('https://youtube.com/channel/UC_example'), undefined);
  assert.equal(youtubeVideo('https://youtube.com.example/watch?v=' + id), undefined);
  assert.equal(youtubeVideo('https://youtube.com/watch?v=invalid'), undefined);
});

test('WordPress video URLs and Hugo shortcodes become playable without changing source files', () => {
  const old = read('posts/2013-11-30-post-119/index.html');
  assert.match(old, /data-youtube-id="Oc8Wk7HYn0E" data-youtube-start="12214"/);
  assert.match(old, /data-youtube-id="xqGL1ZLk3n8" data-youtube-start="38"/);
  assert.match(read('posts/2014-02-12-masuidrive-pakue/index.html'), /data-youtube-id="XQB3H6I8t_4"/);
  assert.match(read('posts/2019-12-17_diary/index.html'), /data-youtube-id="xpaz7nrNmXA"/);
  assert.match(read('posts/2018-12-30_diary/index.html'), /href="https:\/\/youtu.be\/XJreRR0cC3E" data-youtube-id="XJreRR0cC3E"/);
});

test('the official Hatena icon and counter use the canonical article URL, only on individual posts', () => {
  const allPosts = entries.filter((entry) => entry.section === 'posts');
  for (const post of allPosts) {
    const html = read(routeFile(post.url));
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(canonical, new URL(post.url, 'https://takecian.github.io').href);
    assert.equal(html.split('class="hatena-bookmark-button"').length, 2);
    assert.equal(html.split('/js/v4/bookmark_button.js').length, 2);
    assert(html.includes('data-hatena-bookmark-url="' + canonical + '"'));
    assert(html.includes('data-hatena-bookmark-layout="basic-counter"'));
    assert(html.includes('href="https://b.hatena.ne.jp/entry/panel/?url=' + encodeURIComponent(canonical) + '#bbutton"'));
    assert(html.includes('https://b.st-hatena.com/images/entry-button/button-only@2x.png'));
    assert(!html.includes('b.hatena.ne.jp/entry/image/'));
    assert(html.indexOf('class="hatena-bookmarks"') < html.indexOf('</footer></article>'));
  }
  for (const file of ['index.html','posts/index.html','posts/page/2/index.html','note/ramen/index.html','work/cospa_privacypolicy/index.html']) {
    const html = read(file);
    assert(!html.includes('hatena-bookmark-button'), file);
    assert(!html.includes('/js/v4/bookmark_button.js'), file);
  }
});

test('the ramen notebook includes all 52 shops, 55 photos and station labels on the existing URL', () => {
  const html = read('note/ramen/index.html');
  assert.match(html,/rel="canonical" href="https:\/\/takecian\.github\.io\/note\/ramen\//);
  assert.equal([...html.matchAll(/class="ramen-card"/g)].length, 52);
  assert.match(html, /<h2[^>]*>六本木周辺<\/h2>/);
  assert.match(html, /<h3[^>]*>一風堂 六本木店/);
  const roppongi = html.match(/<h2[^>]*>六本木周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(roppongi);
  const kaishin = roppongi.match(/<h3[^>]*>麺処かいしん 六本木店(<span[\s\S]*?)<\/li>/)?.[1];
  assert.ok(kaishin);
  assert.match(kaishin, /#六本木駅/);
  assert.match(kaishin, /roppongi-kaishin[.]jpg[^>]*loading="lazy"/);
  assert.ok(kaishin.includes('https://www.google.com/maps/search/?api=1&amp;query=%E9%BA%BA%E5%87%A6%E3%81%8B%E3%81%84%E3%81%97%E3%82%93%20%E5%85%AD%E6%9C%AC%E6%9C%A8%E5%BA%97%20%E6%9D%B1%E4%BA%AC%E9%83%BD%E6%B8%AF%E5%8C%BA%E5%85%AD%E6%9C%AC%E6%9C%A83-11-7%20%E6%B5%B7%E4%B8%8A%E3%83%93%E3%83%AB1F'));
  const kakiya = roppongi.match(/<h3[^>]*>赤坂麺処 牡蠣や(<span[\s\S]*?)<\/li>/)?.[1];
  assert.ok(kakiya);
  assert.match(kakiya, /#赤坂駅/);
  assert.match(kakiya, /akasaka-kakiya[.]jpg/);
  assert.match(kakiya, /query_place_id=ChIJQxCDsgKLGGARf5FYnILWulI/);
  assert.equal([...html.matchAll(/#六本木駅/g)].length, 16);
  assert.equal([...html.matchAll(/#赤坂駅/g)].length, 3);
  assert.equal([...html.matchAll(/#大門駅/g)].length, 1);
  assert.equal([...html.matchAll(/#麻布十番駅/g)].length, 4);
  assert.equal([...html.matchAll(/#広尾駅/g)].length, 1);
  assert.equal([...html.matchAll(/#六本木一丁目駅/g)].length, 1);
  assert.match(html, /<h3[^>]*>乃木坂 まる彦らーめん/);
  assert.equal([...html.matchAll(/#乃木坂駅/g)].length, 1);
  assert.match(html, /<figcaption[^>]*>うにつけ麺<\/figcaption>/);
  assert.match(html, /href="https:\/\/www\.google\.com\/maps\?cid=16735224251694508307"/);
  assert.match(html, /<h2[^>]*>渋谷周辺<\/h2>[\s\S]*<h2[^>]*>目黒周辺<\/h2>/);
  const shibuya = html.match(/<h2[^>]*>渋谷周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(shibuya);
  assert.equal([...shibuya.matchAll(/class="ramen-card"/g)].length, 3);
  assert.equal([...shibuya.matchAll(/<img /g)].length, 4);
  assert.equal([...shibuya.matchAll(/#渋谷駅/g)].length, 2);
  const hachi = shibuya.match(/<h3[^>]*>HACHI<\/h3>([\s\S]*?)<\/li>/)?.[1];
  assert.ok(hachi);
  assert.match(hachi, /shibuya-hachi-gyoza[.]jpg[\s\S]*shibuya-hachi-spring-rolls[.]jpg/);
  assert.doesNotMatch(hachi, /href=/);
  const meguro = html.match(/<h2[^>]*>目黒周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(meguro);
  assert.equal([...meguro.matchAll(/class="ramen-card"/g)].length, 7);
  assert.equal([...meguro.matchAll(/#目黒駅/g)].length, 7);
  assert.ok(meguro.includes('麺屋 藤しろ'));
  assert.ok(meguro.includes('天下一品 目黒店（閉店）'));
  assert.ok(meguro.includes('目黒魂心家'));
  assert.ok(meguro.includes('野方ホープ 目黒店'));
  assert.ok(meguro.includes('麺家 黒'));
  assert.ok(meguro.includes('づゅる麺 池田'));
  assert.ok(meguro.includes('中華そば 竹むら'));
  const areas = [...html.matchAll(/<h2[^>]*>([^<]+周辺)<\/h2>/g)].map(([, name]) => name);
  assert.equal(areas.indexOf('自由が丘周辺'), areas.indexOf('目黒周辺') + 1);
  const jiyugaoka = html.match(/<h2[^>]*>自由が丘周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(jiyugaoka);
  assert.equal([...jiyugaoka.matchAll(/class="ramen-card"/g)].length, 2);
  assert.match(jiyugaoka, /博多屋台 九州らーめん 翔太[\s\S]*#自由が丘駅/);
  assert.match(jiyugaoka, /\/images\/ramen\/thumbs\/shota-jiyugaoka\.jpg[^>]*loading="lazy"/);
  assert.match(jiyugaoka, /href="https:\/\/www\.google\.com\/maps\/search\//);
  const misokuma = jiyugaoka.match(/<h3[^>]*>北海道らーめん みそ熊 自由が丘店([\s\S]*?)<\/li>/)?.[1];
  assert.ok(misokuma);
  assert.match(misokuma, /#自由が丘駅/);
  assert.match(misokuma, /misokuma-jiyugaoka\.jpg[^>]*loading="lazy"/);
  assert.match(misokuma, /href="https:\/\/www\.google\.com\/maps\/search\//);
  for (const file of ['misokuma-jiyugaoka.jpeg', 'thumbs/misokuma-jiyugaoka.jpg']) {
    const photo = fs.readFileSync('dist/images/ramen/' + file);
    assert(!photo.includes(Buffer.from('Exif\0\0')));
  }
  const shotaPhoto = fs.readFileSync('dist/images/ramen/shota-jiyugaoka.jpeg');
  assert(!shotaPhoto.includes(Buffer.from('Exif\0\0')));
  const musashi = html.match(/<h2[^>]*>武蔵小山・戸越周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(musashi);
  assert.equal([...musashi.matchAll(/class="ramen-card"/g)].length, 9);
  assert.equal([...musashi.matchAll(/#武蔵小山駅/g)].length, 4);
  assert.match(musashi, /九州ラーメン 銀嶺/);
  assert.equal([...musashi.matchAll(/<img /g)].length, 10);
  assert.match(musashi, /hazeryu-chukasoba\.jpg[\s\S]*hazeryu-mazesoba\.jpg/);
  assert.match(musashi, /楽観 武蔵小山店のGoogle マップ/);
  assert.equal([...musashi.matchAll(/#戸越銀座駅/g)].length, 3);
  assert.equal([...musashi.matchAll(/#戸越駅/g)].length, 2);
  assert.match(musashi, /KAGOSIMA 隼人のGoogle マップ/);
  const kawasaki = html.match(/<h2[^>]*>川崎周辺<\/h2>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(kawasaki);
  const kawasakiCards = [...kawasaki.matchAll(/<li class="ramen-card"[^>]*>([\s\S]*?)<\/li>/g)].map(([, card]) => card);
  const kawasakiShops = [
    ['新橋ニューともちんラーメン 川崎駅前店', '京急川崎駅', 'tomochin'],
    ['一蘭 川崎店', '京急川崎駅', 'ichiran'],
    ['ラーメン暖暮 川崎店', '京急川崎駅', 'danbo'],
    ['ラーメン 武松家', '京急川崎駅', 'iekei'],
  ];
  assert.equal(kawasakiCards.length, kawasakiShops.length);
  for (const [index, [name, station, photo]] of kawasakiShops.entries()) {
    const card = kawasakiCards[index];
    assert.ok(card.includes(name));
    assert.ok(card.includes('#' + station));
    assert.ok(card.includes('/images/ramen/thumbs/kawasaki-' + photo + '.jpg'));
    assert.match(card, /loading="lazy"/);
    assert.match(card, /href="https:\/\/www\.google\.com\/maps/);
    assert.ok(fs.existsSync('dist/images/ramen/kawasaki-' + photo + '.jpeg'));
  }
  assert.match(kawasakiCards[3], /query_place_id=ChIJIait8aJgGGARp00_RCMvTLI/);
  assert.match(kawasakiCards[2], /<template[^>]*><iframe [^>]*title="ラーメン暖暮 川崎店のGoogle マップ"/);
  assert.match(html,/一三五 醤油/);
  assert.match(html,/一三五 味噌/);
  const photos = [...html.matchAll(/src="(\/images\/ramen\/thumbs\/[^"]+)"/g)];
  assert.equal(photos.length, 55);
  for (const [, path] of photos) {
    const photo = fs.readFileSync('dist' + decodeURIComponent(path));
    assert(photo.length < 60000);
    assert(!photo.includes(Buffer.from('Exif\0\0')));
  }
  assert.equal([...html.matchAll(/<template[^>]*><iframe [^>]*src="https:\/\/www\.google\.com\/maps\/embed\?pb=/g)].length, 6);
  assert.equal([...html.matchAll(/Google マップで見る/g)].length - [...html.matchAll(/から地図を開けます/g)].length, 47);
  assert.equal([...html.matchAll(/食べログで見る/g)].length, 4);
  assert.doesNotMatch(read('note/index.html'), /class="ramen-card"/);
});

// Check JPEG metadata, not the compressed photo or ICC-profile creation dates.
function captureTimestampTags(photo) {
  assert.equal(photo.readUInt16BE(0), 0xffd8);
  const tags = [];
  for (let offset = 2; offset + 3 < photo.length;) {
    assert.equal(photo[offset++], 0xff);
    while (photo[offset] === 0xff) offset++;
    const marker = photo[offset++];
    if (marker === 0xda || marker === 0xd9) break;
    const length = photo.readUInt16BE(offset);
    assert(length >= 2 && offset + length <= photo.length);
    const segment = photo.subarray(offset + 2, offset + length);
    offset += length;
    if (marker !== 0xe1) continue;
    if (segment.subarray(0, 6).equals(Buffer.from('Exif\0\0'))) {
      const tiff = segment.subarray(6);
      const little = tiff.subarray(0, 2).toString() === 'II';
      assert(little || tiff.subarray(0, 2).toString() === 'MM');
      const u16 = (i) => little ? tiff.readUInt16LE(i) : tiff.readUInt16BE(i);
      const u32 = (i) => little ? tiff.readUInt32LE(i) : tiff.readUInt32BE(i);
      assert.equal(u16(2), 42);
      const visited = new Set();
      const timestamp = new Set([0x0132, 0x9003, 0x9004, 0x9010, 0x9011, 0x9012, 0x9290, 0x9291, 0x9292]);
      function scanIfd(start, group) {
        if (!start || visited.has(start)) return;
        visited.add(start);
        const count = u16(start);
        for (let i = 0; i < count; i++) {
          const entry = start + 2 + i * 12;
          const tag = u16(entry);
          if (group === 'GPS' ? tag === 0x0007 || tag === 0x001d : timestamp.has(tag)) {
            tags.push(group + ':' + tag.toString(16));
          }
          if (tag === 0x8769 || tag === 0x8825) {
            scanIfd(u32(entry + 8), tag === 0x8825 ? 'GPS' : 'EXIF');
          }
        }
        scanIfd(u32(start + 2 + count * 12), group);
      }
      scanIfd(u32(4), 'IFD');
    } else if (segment.subarray(0, 29).toString() === 'http://ns.adobe.com/xap/1.0/\0') {
      if (/\b(?:DateTimeOriginal|DateTimeDigitized|CreateDate|ModifyDate|DateCreated|GPSTimeStamp|GPSDateStamp|GPSDateTime|MetadataDate)\b/.test(segment.toString('utf8'))) {
        tags.push('XMP timestamp');
      }
    }
  }
  return tags;
}

test('ramen JPEGs in the current tree and deployed assets omit capture timestamps', () => {
  // Positive control: the immutable old baseline still has timestamps.
  const legacy = execFileSync('git', ['show', publishedBaseline + ':images/ramen/IMG_5581.jpeg'], { maxBuffer: 20 * 1024 * 1024 });
  assert(captureTimestampTags(legacy).length > 0);
  for (const directory of ['images/ramen', 'static/images/ramen', 'dist/images/ramen']) {
    const files = fs.readdirSync(directory, { recursive: true }).filter((file) => /\.(jpe?g)$/i.test(file));
    assert(files.length > 0, directory);
    for (const file of files) {
      assert.deepEqual(captureTimestampTags(fs.readFileSync(directory + '/' + file)), [], directory + '/' + file);
    }
  }
  // The old paths must still resolve through the sanitized static copy,
  // never by falling back to the original public baseline.
  for (const file of ['IMG_5581.jpeg', '九州じゃんがら芝大門.jpeg', '油そば_東京麺珍亭本舗.jpeg']) {
    assert(fs.readFileSync('static/images/ramen/' + file).equals(fs.readFileSync('dist/images/ramen/' + file)));
  }
});

test('GA4 is only offered in an enabled release and starts unless opted out', () => {
  const id = process.env.PAGES_GA4_MEASUREMENT_ID ?? '';
  const expected = isRelease && /^G-[A-Z0-9]{8,20}$/.test(id);
  for (const path of [
    'index.html', 'page/2/index.html', 'posts/index.html', 'posts/page/2/index.html',
    'posts/2026-05-31_diary/index.html', 'note/index.html', 'note/ramen/index.html',
    'note/cooking/index.html', 'work/index.html', 'work/work/index.html',
    'about/index.html', 'about/about/index.html',
  ]) {
    const html = read(path);
    assert.equal([...html.matchAll(/id="site-analytics"/g)].length, expected ? 1 : 0, path);
    assert.doesNotMatch(html, /<script[^>]+src=["']https:\/\/www\.googletagmanager\.com/);
    if (expected) {
      assert.ok(html.includes(id), path);
      assert.match(html, /if \(isAllowed\(\)\) start\(\)/);
      assert.match(html, /localStorage.getItem\(key\) !== 'denied'/);
      assert.match(html, /localStorage.setItem\(key, 'denied'\)/);
      assert.match(html, /allow_google_signals: false/);
    }
  }
  for (const path of [
    'work/cospa_privacypolicy/index.html', 'work/checklista_privacypolicy/index.html',
    '404.html',
    'my-tv-side-control/privacy/index.html', 'my-tv-side-control/support/index.html',
    'delayed-camera/privacy/index.html',
  ]) {
    const html = read(path);
    assert.doesNotMatch(html, /id="site-analytics"|googletagmanager\.com\/gtag\/js/, path);
    if (id) assert.ok(!html.includes(id), path);
  }
});

test('pages expose matching search and social metadata with an absolute sharing image', () => {
  for (const file of ['index.html', 'note/ramen/index.html', 'posts/2026-05-31_diary/index.html', 'posts/page/2/index.html']) {
    const html = read(file);
    const value = (key) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1];
    assert(value('description'));
    assert.equal(value('og:description'), value('description'));
    assert.equal(value('twitter:description'), value('description'));
    assert.equal(value('og:title'), html.match(/<title>(.*?)<\/title>/)?.[1]);
    assert.equal(value('og:url'), html.match(/rel="canonical" href="([^"]+)"/)?.[1]);
    assert.equal(value('og:image'), 'https://takecian.github.io/images/og-default.png');
    assert.equal(value('twitter:image'), value('og:image'));
    assert.equal(value('twitter:card'), 'summary_large_image');
  }
  assert.match(read('posts/2026-05-31_diary/index.html'), /property="og:type" content="article"/);
  assert.match(read('index.html'), /property="og:type" content="website"/);
  assert.notEqual(read('note/ramen/index.html').match(/name="description" content="([^"]*)"/)?.[1], read('index.html').match(/name="description" content="([^"]*)"/)?.[1]);
  assert(fs.statSync('dist/images/og-default.png').size > 0);
});

test('metadata supports explicit front matter and strips markup from generated descriptions', async () => {
  const { entryMetadata, imageUrl } = await import('../src/lib/metadata.mjs');
  const explicit = entryMetadata({ title: 'Example', description: 'A &amp; B', image: '/images/example.jpg', imageAlt: 'Example photo' }, '<p>Unused text</p>');
  assert.equal(explicit.description, 'A & B');
  assert.equal(explicit.imageAlt, 'Example photo');
  assert.equal(imageUrl(explicit.image, 'https://takecian.github.io'), 'https://takecian.github.io/images/example.jpg');
  const generated = entryMetadata({ title: 'Example' }, '<p><img src="x" /></p><p>Hello <strong>world</strong> &amp; friends.</p>');
  assert.equal(generated.description, 'Hello world & friends.');
  assert.equal(imageUrl('javascript:alert(1)', 'https://takecian.github.io'), 'https://takecian.github.io/images/og-default.png');
});

test('shared header offers lazy-loaded title and body search of public entries', async () => {
  const { filterExplorer, explorerSnippet } = await import('../src/lib/home-explorer.mjs');
  const index = JSON.parse(read('search-index.json'));
  for (const path of ['index.html', 'posts/index.html', 'note/ramen/index.html', 'work/work/index.html']) {
    const html = read(path);
    assert.match(html, /<header class="site-header[^>]*>[\s\S]+?<site-search/);
    assert.match(html, /ページ内検索/);
    assert.match(html, /<dialog[^>]+aria-labelledby="site-search-title"/);
    assert.match(html, /<label[^>]+for="site-search-input"/);
    const [search] = html.match(/<site-search\b[^>]*>[\s\S]*?<\/site-search>/);
    assert.match(search, /<button[^>]+aria-label="ページ内検索"[^>]*>\s*<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>\s*<\/button>/);
    assert.doesNotMatch(search, /data-category|aria-pressed|検索するカテゴリ/);
    assert.doesNotMatch(html, /data-index|data-home-explorer/);
  }
  assert(index.every(({ url }) => fs.existsSync('dist/'+routeFile(url))));
  assert(!index.some(({ url }) => /privacy|support/.test(url)));
  assert(!index.some(({ url }) => allEntries.some((entry) => entry.excluded && entry.url === url)));
  const ramen = ({ url }) => url === '/note/ramen/';
  assert(filterExplorer(index, 'all', '  らーめん  ').some(ramen));
  assert(filterExplorer(index, 'all', 'みそ熊').some(ramen));
  assert(!filterExplorer(index, 'posts', 'みそ熊').some(ramen));
  assert.match(explorerSnippet(index.find(ramen).body, 'みそ熊'), /みそ熊/);
  assert(filterExplorer(index, 'work', 'ＷＯＲＫ').some(({ url }) => url === '/work/work/'));
  assert.deepEqual(filterExplorer(index, 'all', 'xyzzy-unmatched'), []);
  const scores = [
    { title: '本文だけ', section: 'note', body: 'ラーメン' },
    { title: 'ラーメン', section: 'note', body: 'みそ熊' },
  ];
  assert.deepEqual(filterExplorer(scores, 'all', 'ラーメン'), [scores[1], scores[0]]);
  assert.deepEqual(filterExplorer(scores, 'all', 'ラーメン みそ熊'), [scores[1]]);
});
