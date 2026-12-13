import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

test('保存完整榜单并重试临时失败的资料和翻译', async t => {
  const root = await mkdtemp(join(tmpdir(), 'star-refresh-'));
  const fetchOriginal = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = fetchOriginal;
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, 'dist'));
  await copyFile(new URL('./refresh.mjs', import.meta.url), join(root, 'refresh.mjs'));
  const file = join(root, 'dist', 'rankings.js');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  const day = offset => new Date(Date.parse(today + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  const projects = Array.from({ length: 30 }, (_, i) => ({
    repo: 'fixture/project-' + i, stars: 30 - i,
    description: '已有简介', descriptionZh: '已有简介', screenshots: [], totalStars: 900
  }));
  const archive = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [day(i - 61), projects]));
  await writeFile(file, 'window.rankings = ' + JSON.stringify(archive) + ';\n');
  const incoming = projects.map(({ repo, stars }, i) => ({
    day: day(-1), repo: i < 3 ? 'fixture/new-' + i : repo, stars
  }));
  let recovered = false;
  let permanentRequests = 0;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'play.clickhouse.com') {
      return new Response(url.searchParams.get('query').includes('max(created_at)')
        ? today + ' 06:00:00' : incoming.map(row => JSON.stringify(row)).join('\n'));
    }
    if (url.hostname === 'github.com') {
      if (url.pathname.endsWith('new-0') && !recovered) return new Response('', { status: 429 });
      if (url.pathname.endsWith('new-2')) {
        permanentRequests++;
        return new Response('', { status: 404 });
      }
      return new Response('<meta name="description" content="A useful project"><script type="application/json">{"stargazerCount":1234}</script>');
    }
    assert.equal(url.hostname, 'translate.google.com');
    if (!recovered) return new Response('', { status: 503 });
    const calls = JSON.parse(options.body.get('f.req'))[0];
    return new Response(JSON.stringify(calls.map(call => {
      const [source] = JSON.parse(call[1])[0];
      return ['wrb.fr', 'MkEWBc', JSON.stringify([null, [[[null, null, null, null, null, [['有用的项目']]]], null, null, null, [source]]])];
    })));
  };
  const script = pathToFileURL(join(root, 'refresh.mjs')).href;
  const read = async () => JSON.parse((await readFile(file, 'utf8')).trim().slice(18, -1));
  await import(script + '?outage');
  let saved = await read();
  assert.equal(Object.keys(saved).length, 60);
  assert.equal(saved[day(-61)], undefined);
  assert.equal(saved[day(-1)].length, 30);
  assert.equal(saved[day(-1)][0].metadataStatus, 'pending');
  assert.equal(saved[day(-1)][1].translationPending, true);
  assert.equal(saved[day(-1)][1].totalStars, 1234);
  recovered = true;
  await import(script + '?recovered');
  saved = await read();
  assert.equal(saved[day(-1)][0].descriptionZh, '有用的项目');
  assert.equal(saved[day(-1)][1].descriptionZh, '有用的项目');
  assert.equal(saved[day(-1)][1].translationPending, undefined);
  assert.equal(saved[day(-1)][0].totalStars, 1234);
  assert.equal(permanentRequests, 1);
});
