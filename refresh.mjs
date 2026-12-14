import { readFile, writeFile, rename } from 'node:fs/promises';

const retentionDays = 60;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
const watermark = (await query("SELECT max(created_at) FROM github_events WHERE event_type = 'WatchEvent'")).trim();
const latestEvent = new Date(watermark.replace(' ', 'T') + 'Z');
if (!Number.isFinite(latestEvent.getTime())) throw new Error('无效的事件时间');
const sourceDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai'}).format(latestEvent);
const endDay = sourceDay < today ? sourceDay : today;
const todayUtc = Date.parse(endDay + 'T00:00:00Z');
const windowDates = Array.from({length: retentionDays}, (_, index) =>
  new Date(todayUtc - (retentionDays - index) * 86400000).toISOString().slice(0, 10)
);
const first = windowDates[0];
const file = new URL('./dist/rankings.js', import.meta.url);
const previous = await readFile(file, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return 'window.rankings = {};';
});
const archive = JSON.parse(previous.slice('window.rankings = '.length).trim().replace(/;$/, ''));

async function request(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(40000), headers: { 'User-Agent': 'GitHub-Star-Daily' } });
  if (!response.ok) throw Object.assign(new Error(`${response.status} ${url}`), {status: response.status});
  return response.text();
}

const sql = `
SELECT toDate(created_at, 'Asia/Shanghai') AS day, repo_name AS repo, count() AS stars
FROM github_events
WHERE event_type = 'WatchEvent'
  AND created_at >= toDateTime('${first} 00:00:00', 'Asia/Shanghai')
  AND created_at < toDateTime('${endDay} 00:00:00', 'Asia/Shanghai')
GROUP BY day, repo
ORDER BY day, stars DESC, repo
LIMIT 50 BY day
FORMAT JSONEachRow`;
async function query(sql) {
  const url = 'https://play.clickhouse.com/?' + new URLSearchParams({user: 'play', query: sql});
  for (let attempt = 0; ; attempt++) {
    try {
      return await request(url);
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}
if (Object.keys(archive).some(day => day >= endDay)) throw new Error('上游事件延迟，保留已有榜单');
const rows = (await query(sql)).trim().split('\n').filter(Boolean).map(JSON.parse);
const newRows = rows.filter(({day}) => archive[day]?.length !== 50);
const retainedProjects = windowDates.flatMap(day => archive[day] ?? []);
const knownProjects = Object.values(archive).flat();
const metadata = new Map(knownProjects.filter(row =>
  row.description || row.screenshots.length || row.metadataStatus === 'ready' || row.metadataStatus === 'unavailable'
).map(row => [row.repo, row]));
const retry = retainedProjects.filter(row => row.metadataStatus === 'pending');
const legacy = [...new Set(retainedProjects.filter(row =>
  !row.metadataStatus && !row.description && !row.screenshots.length && !metadata.has(row.repo)
).map(row => row.repo))].slice(0, 12);
const pending = [...new Set([...newRows.filter(row => !archive[row.day]?.some(old => old.repo === row.repo) || !metadata.has(row.repo)).map(row => row.repo), ...retry.map(row => row.repo), ...legacy])]
  .filter(repo => !metadata.has(repo) || metadata.get(repo).metadataStatus !== 'unavailable');
const missingTotals = [...metadata.values()].filter(project =>
  project.totalStars === undefined && project.metadataStatus !== 'unavailable'
).map(project => project.repo);
const requests = [...new Set([...pending, ...missingTotals])];
const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (match, value) => {
  if (value.startsWith('#')) {
    const code = value[1].toLowerCase() === 'x' ? parseInt(value.slice(2), 16) : Number(value.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }
  return {amp:'&', quot:'"', apos:"'", lt:'<', gt:'>'}[value] ?? match;
});
async function getProject(repo) {
  const url = 'https://github.com/' + repo;
  try {
    const html = await request(url);
    const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1]
      ?? html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i)?.[1] ?? '';
    const summary = html.match(/class="f4 my-3"[^>]*>([\s\S]*?)<\/p>/i)?.[1];
    const readme = html.match(/<article\b[^>]*markdown-body[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? '';
    const screenshots = [];
    for (const match of readme.matchAll(/<img\b[^>]*>/gi)) {
      const tag = match[0];
      const raw = tag.match(/\ssrc="([^"]+)"/i)?.[1];
      if (!raw) continue;
      const alt = decode(tag.match(/\salt="([^"]*)"/i)?.[1] ?? '');
      const source = new URL(decode(raw), url);
      const label = alt + ' ' + source.pathname;
      if (source.protocol !== 'https:' || /badge|shields\.io|logo|avatar|\.svg$|opengraph/i.test(label)) continue;
      if (!/screenshot|screen[ -]?shot|preview|demo|interface|dashboard|overview|截图|预览|github.*assets/i.test(label)
          && !(/\.(png|webp|jpe?g|gif)$/i.test(source.pathname) && /\/docs\/|\/images\/|\/assets\//i.test(source.pathname))) continue;
      if (!screenshots.some(image => image.url === source.href)) screenshots.push({url: source.href, alt: alt || repo + ' 项目截图'});
      if (screenshots.length === 3) break;
    }
    const rawTotal = html.match(/"stargazerCount":(\d+)/)?.[1];
    const totalStars = rawTotal === undefined ? null : Number(rawTotal);
    return {totalStars, description: decode((summary ?? description).trim()).replace(/\s+[-–]\s+GitHub\s*$/i, ''), screenshots, metadataStatus: 'ready'};
  } catch (error) {
    console.warn(`项目资料读取失败 ${repo}: ${error.message}`);
    const metadataStatus = [404, 410].includes(error.status) ? 'unavailable' : 'pending';
    return {description: '', screenshots: [], metadataStatus};
  }
}

let cursor = 0;
await Promise.all(Array.from({length: 8}, async () => {
  while (cursor < requests.length) {
    const repo = requests[cursor++];
    const cached = metadata.get(repo);
    const fetched = await getProject(repo);
    if (cached && fetched.metadataStatus !== 'ready') {
      if (fetched.metadataStatus === 'unavailable' && cached.totalStars === undefined) {
        metadata.set(repo, {...cached, totalStars: null});
      }
      continue;
    }
    if (cached?.descriptionZh && cached.description === fetched.description) {
      fetched.descriptionZh = cached.descriptionZh;
    }
    metadata.set(repo, fetched);
  }
}));
const additions = Object.groupBy(newRows, row => row.day);
for (const [day, projects] of Object.entries(additions)) {
  if (projects.length !== 50) throw new Error(`${day} 榜单只有 ${projects.length} 个项目`);
  archive[day] = projects.map(({repo, stars}) => {
    const { description, screenshots, metadataStatus, descriptionZh, totalStars } = metadata.get(repo);
    return {repo, stars: Number(stars), description, screenshots, metadataStatus, descriptionZh, totalStars};
  });
}
for (const day of windowDates) {
  if (archive[day]?.length !== 50) throw new Error(day + ' 榜单缺失或不足 50 项');
}
const retained = Object.fromEntries(windowDates.map(day => [day, archive[day]]));
const pruned = Object.keys(archive).length - windowDates.length;
for (const project of Object.values(retained).flat()) {
  const result = metadata.get(project.repo);
  if (!result) continue;
  if (result.totalStars !== undefined) project.totalStars = result.totalStars;
  if (project.description || project.screenshots.length || project.metadataStatus === 'ready' || project.metadataStatus === 'unavailable') continue;
  const { description, screenshots, metadataStatus, descriptionZh } = result;
  Object.assign(project, { description, screenshots, metadataStatus, descriptionZh });
}
const translations = new Map();
const projectsByText = new Map();
for (const project of Object.values(retained).flat()) {
  const text = project.description
    .replace(/\s+[-–]\s+[^\s/]+\/[^\s/]+$/, '')
    .replace(/(?:^|\s+)Contribute to \S+ development by creating an account on GitHub\.$/i, '')
    .trim();
  if (!text) continue;
  if (project.descriptionZh) translations.set(text, project.descriptionZh);
  if (!projectsByText.has(text)) projectsByText.set(text, []);
  projectsByText.get(text).push(project);
}

async function translateBatch(texts) {
  const calls = texts.map(text => ['MkEWBc', JSON.stringify([[text, 'auto', 'zh-CN', true], [null]]), null, 'generic']);
  const response = await fetch('https://translate.google.com/_/TranslateWebserverUi/data/batchexecute?rpcids=MkEWBc', {
    method: 'POST',
    body: new URLSearchParams({'f.req': JSON.stringify([calls])}),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('翻译服务返回 HTTP ' + response.status);
  const body = await response.text();
  for (const line of body.split('\n').filter(value => value.startsWith('[['))) {
    for (const item of JSON.parse(line)) {
      if (item[0] !== 'wrb.fr' || item[1] !== 'MkEWBc' || !item[2]) continue;
      const result = JSON.parse(item[2]);
      const original = result[1]?.[4]?.[0];
      const chinese = result[1]?.[0]?.flatMap(part => part[5] ?? []).map(part => part[0]).join(' ').trim();
      if (texts.includes(original) && chinese) translations.set(original, chinese);
    }
  }
}

let changedDescriptions = 0;
const missing = [...projectsByText.keys()].filter(text => !translations.has(text));
for (let start = 0; start < missing.length; start += 8) {
  const batch = missing.slice(start, start + 8);
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = batch.filter(text => !translations.has(text));
    if (!remaining.length) break;
    try {
      await translateBatch(remaining);
    } catch (error) {
      if (attempt === 2) console.warn(error.message);
    }
  }
  if (batch.some(text => !translations.has(text))) console.warn('部分项目简介待翻译');
}
for (const [text, projects] of projectsByText) {
  for (const project of projects) {
    if (project.descriptionZh) continue;
    const translated = translations.get(text);
    if (!translated) {
      project.translationPending = true;
      continue;
    }
    project.descriptionZh = translated;
    delete project.translationPending;
    changedDescriptions++;
  }
}
const next = 'window.rankings = ' + JSON.stringify(retained) + ';\n';
if (next !== previous) {
  const temporary = new URL('./dist/rankings.tmp', import.meta.url);
  await writeFile(temporary, next);
  await rename(temporary, file);
}
console.log(`已归档 ${windowDates.length} 天，本次新增 ${newRows.length} 条记录，补齐 ${changedDescriptions} 条中文简介，移除 ${pruned} 天`);
