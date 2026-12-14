const rankings = window.rankings ?? {};
const dates = Object.keys(rankings).sort().reverse();
const rail = document.querySelector('#date-rail');
const requested = new URLSearchParams(location.search).get('date');
let selectedDate = dates.includes(requested) ? requested : dates[0];
const list = document.querySelector('#projects');
const template = document.querySelector('#project-template');
const status = document.querySelector('#status');
const leadersPanel = document.querySelector('#leaders-panel');
const leaders = document.querySelector('#leaders');
const number = new Intl.NumberFormat('zh-CN');
const favoritesView = new URLSearchParams(location.search).get('view') === 'favorites';
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const storageKey = 'github-star-daily:favorites';
const storageStatus = document.querySelector('#storage-status');
const latestProjects = new Map();
for (const date of dates) {
  for (const project of rankings[date]) {
    const key = project.repo.toLowerCase();
    if (!latestProjects.has(key)) latestProjects.set(key, project);
  }
}

function readFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return new Map(saved.map(project => [project.repo.toLowerCase(), project]));
  } catch {
    return new Map();
  }
}

let favorites = readFavorites();

function updateButton(button, project) {
  const saved = favorites.has(project.repo.toLowerCase());
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', '收藏 ' + project.repo);
  button.querySelector('.favorite-icon').textContent = saved ? '★' : '☆';
  button.querySelector('.favorite-label').textContent = saved ? '已收藏' : '收藏';
}

document.body.classList.toggle('favorites-view', favoritesView);
document.querySelector(favoritesView ? '#nav-favorites' : '#nav-ranking').setAttribute('aria-current', 'page');
if (favoritesView) {
  document.title = '收藏项目 - GitHub 每日 Star 榜';
  document.querySelector('h1').textContent = '收藏项目';
  document.querySelector('.intro p').textContent = '收藏保存在此浏览器中。';
  document.querySelector('.date-control').hidden = true;
  document.querySelector('.count-heading').textContent = '总 Star';
}

function repoUrl(repo) {
  return 'https://github.com/' + repo.split('/').map(encodeURIComponent).join('/');
}

function renderDiscovery(date, projects) {
  const day = Date.parse(date);
  const yesterday = new Date(day - 86400000).toISOString().slice(0, 10);
  const previous = rankings[yesterday];
  const positions = new Map(previous?.map((p,i) => [p.repo.toLowerCase(), i+1]));
  const counts = new Map();
  for (const d of dates.filter(d => d <= date && Date.parse(d) > day - 7*86400000)) {
    for (const p of rankings[d]) {
      const key = p.repo.toLowerCase();
      counts.set(key,(counts.get(key) ?? 0)+1);
    }
  }
  const today = projects.map((p,i) => ({
    repo:p.repo, rank:i+1, previous:positions.get(p.repo.toLowerCase()), days:counts.get(p.repo.toLowerCase())
  }));
  const container = document.querySelector('#discovery');
  container.replaceChildren();
  function panel(icon, title, subtitle, rows, metric, empty) {
    const section = document.createElement('section');
    section.innerHTML = '<header><h2></h2><small></small></header>';
    section.dataset.signal = icon;
    const paths = {
      radar: '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="6" opacity=".4"/><path class="glyph" d="M16 16 25 8"/><circle cx="12" cy="20" r="1.5" fill="currentColor"/>',
      boost: '<path opacity=".45" d="M4 26h24M7 22v-3m6 3v-6m6 6v-9"/><path class="glyph" d="m5 17 8-8 4 4L27 3m-8 0h8v8"/>',
      orbit: '<circle cx="16" cy="16" r="4" fill="currentColor"/><g class="glyph"><ellipse cx="16" cy="16" rx="14" ry="7" transform="rotate(-35 16 16)"/><circle cx="26" cy="8" r="2.5" fill="currentColor"/></g>'
    };
    const heading = section.querySelector('h2');
    heading.innerHTML = '<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8">' + paths[icon] + '</svg>';
    heading.append(title);
    section.querySelector('small').textContent = subtitle;
    for (const item of rows.slice(0,3)) {
      const link = document.createElement('a');
      link.href = '#rank-' + item.rank;
      link.innerHTML = '<span></span><strong></strong>';
      link.firstChild.textContent = item.repo;
      link.lastChild.textContent = metric(item);
      section.append(link);
    }
    if (!rows.length) {
      const p = document.createElement('p');
      p.textContent = empty;
      section.append(p);
    }
    container.append(section);
  }
  const missing = '缺少昨日榜单，暂无法比较。';
  panel('radar','新进榜','昨日榜外 → 今日前 50',previous ? today.filter(p => !p.previous) : [],
    p => '第 '+p.rank+' 名',previous ? '今天没有新进榜项目。' : missing);
  panel('boost','排名跃升','较昨日提升名次',today.filter(p => p.previous > p.rank)
    .sort((a,b) => (b.previous-b.rank)-(a.previous-a.rank)),
    p => '↑ '+(p.previous-p.rank)+' 位',previous ? '今天没有排名上升的项目。' : missing);
  panel('orbit','七日常客','近 7 日 · 含本日',today.filter(p => p.days > 1).sort((a,b) => b.days-a.days),
    p => p.days+' 天上榜','近七日已归档榜单中，暂无重复上榜的当日项目。');
}

function renderLeaders(projects) {
  const scale = projects[0]?.stars || 1;
  const rows = projects.slice(0, 3).map((project, index) => {
    const row = document.createElement('li');
    const rank = document.createElement('span');
    rank.className = 'rank';
    rank.setAttribute('aria-hidden', 'true');
    rank.textContent = String(index + 1);

    const link = document.createElement('a');
    link.href = '#rank-' + (index + 1);
    link.textContent = project.repo;

    const count = document.createElement('strong');
    count.textContent = '+' + number.format(project.stars);
    count.className = 'leader-count';

    const track = document.createElement('div');
    track.className = 'track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.style.width = (project.stars / scale * 100) + '%';
    track.append(bar);
    row.append(rank, link, count, track);
    return row;
  });
  leaders.replaceChildren(...rows);
  leadersPanel.hidden = !rows.length;
}

const dateButtons = new Map();
for (const date of [...dates].reverse()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = date.slice(5).replace('-', '/');
  button.setAttribute('aria-label', date);
  button.setAttribute('aria-pressed', String(date === selectedDate));
  button.addEventListener('click', () => selectDate(date));
  rail.append(button);
  dateButtons.set(date, button);
}
const leftArrow = document.querySelector('#date-left');
const rightArrow = document.querySelector('#date-right');
let lastEdge;
let coastFrame;
function stopCoast() {
  cancelAnimationFrame(coastFrame);
}
function updateArrows() {
  leftArrow.disabled = rail.scrollLeft <= 1;
  rightArrow.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
  const edge = leftArrow.disabled ? leftArrow : rightArrow.disabled ? rightArrow : null;
  if (edge && edge !== lastEdge && lastEdge !== undefined && motion.matches) {
    edge.animate([{color:'#fff',opacity:1,boxShadow:'0 0 16px #29faff, inset 0 0 9px #ff41c5'}, {opacity:.42,boxShadow:'none'}], {duration:480});
  }
  lastEdge = edge;
}
for (const [arrow, direction] of [[leftArrow, -1], [rightArrow, 1]]) {
  arrow.addEventListener('click', () => {
    stopCoast();
    rail.scrollBy({
    left: direction * Math.max(1, rail.clientWidth - 30),
    behavior: motion.matches ? 'smooth' : 'instant'
    });
  });
}
let drag = null;
rail.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0 || !event.target.closest('button')) return;
  stopCoast();
  drag = {id:event.pointerId, x:event.clientX, start:rail.scrollLeft, lastX:event.clientX, time:event.timeStamp, speed:0};
});
rail.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  if (!event.buttons) { endDrag(); return; }
  const distance = event.clientX - drag.x;
  if (!rail.hasPointerCapture(drag.id)) {
    if (Math.abs(distance) < 5) return;
    rail.setPointerCapture(drag.id);
    rail.classList.add('dragging');
  }
  const dt = Math.max(4, event.timeStamp - drag.time);
  const speed = (drag.lastX - event.clientX) / dt;
  drag.speed = .35 * drag.speed + .65 * speed;
  drag.lastX = event.clientX;
  drag.time = event.timeStamp;
  rail.scrollLeft = drag.start - distance;
});
function endDrag() {
  drag = null;
  rail.classList.remove('dragging');
}
window.addEventListener('pointerup', event => {
  if (drag?.id !== event.pointerId) return;
  if (rail.hasPointerCapture(drag.id) && event.timeStamp - drag.time < 100 && motion.matches) {
    let speed = Math.max(-3, Math.min(3, drag.speed));
    let last = performance.now();
    let position = rail.scrollLeft;
    function coast(now) {
      const dt = Math.min(40, now - last);
      last = now;
      position += speed * dt;
      rail.scrollLeft = position;
      speed *= Math.exp(-dt / 170);
      if (Math.abs(speed) > .024 && position > 0 && position < rail.scrollWidth - rail.clientWidth) {
        coastFrame = requestAnimationFrame(coast);
      }
    }
    coastFrame = requestAnimationFrame(coast);
  }
  endDrag();
});
rail.closest('.date-control').addEventListener('wheel', event => {
  if (event.ctrlKey || !event.cancelable || rail.scrollWidth <= rail.clientWidth) return;
  event.preventDefault();
  stopCoast();
  const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rail.clientWidth : 1;
  rail.scrollLeft += delta * unit;
}, {passive:false});
rail.addEventListener('pointercancel', endDrag);
rail.addEventListener('lostpointercapture', endDrag);
rail.addEventListener('scroll', updateArrows, {passive:true});
new ResizeObserver(() => {
  if (!favoritesView) revealDate();
  updateArrows();
}).observe(rail);
document.querySelector('#date-latest').addEventListener('click', () => {
  if (dates.length) selectDate(dates[0], motion.matches ? 'smooth' : 'instant');
});
function revealDate(behavior = 'instant') {
  const button = dateButtons.get(selectedDate);
  if (button) rail.scrollTo({left:button.offsetLeft - (rail.clientWidth - button.offsetWidth) / 2, behavior});
}
if (!favoritesView) revealDate();

const trendDays = dates.slice(0, 7).reverse().map(date => ({
  date,
  total: rankings[date].reduce((sum, project) => sum + project.stars, 0)
}));
const trendButtons = new Map();
if (!favoritesView && trendDays.length) {
  const trendScale = Math.max(1, ...trendDays.map(day => day.total));
  const chart = document.querySelector('#trend-days');
  for (const {date, total} of trendDays) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', date + ' 前 50 名合计新增 ' + number.format(total) + ' 个 Star');
    const tooltip = document.createElement('span');
    tooltip.className = 'trend-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    const tooltipDate = document.createElement('time');
    tooltipDate.dateTime = date;
    tooltipDate.textContent = date;
    const tooltipTotal = document.createElement('strong');
    tooltipTotal.textContent = '+' + number.format(total) + ' Star';
    tooltip.append(tooltipDate, tooltipTotal);
    button.style.setProperty('--bar-delay', trendButtons.size * 45 + 'ms');
    const count = document.createElement('span');
    count.textContent = number.format(total);
    const track = document.createElement('span');
    track.className = 'trend-track';
    const bar = document.createElement('span');
    bar.style.height = (total / trendScale * 100) + '%';
    track.append(bar);
    const label = document.createElement('time');
    label.dateTime = date;
    label.textContent = date.slice(5).replace('-', '/');
    button.append(count, track, label, tooltip);
    button.addEventListener('click', () => {
      selectDate(date);
    });
    trendButtons.set(date, button);
    chart.append(button);
  }
  document.querySelector('#trend-panel').hidden = false;
}

const readPrefix = 'github-star-radar:read:';
const readDays = new Set();
const legacyDays = new Set();
const modeKey = 'github-star-radar:unread-only';
const unreadButton = document.querySelector('#only-unread');
const allButton = document.querySelector('#show-all');
const fold = document.querySelector('#fold-read');
const counts = document.querySelector('#read-count');
let unreadOnly = true;
let expanded = false;
try {
  unreadOnly = localStorage.getItem(modeKey) !== 'all';
} catch {
  // Keep the default in private browsing.
}

function updateCounts(total, seen) {
  counts.textContent = '共 ' + total + ' 项 · 未读 ' + (total - seen) + ' · 已浏览 ' + seen;
}

function filterProjects() {
  const seen = new Set();
  for (const day of dates) {
    const limit = readDays.has(day) ? rankings[day].length : legacyDays.has(day) ? 30 : 0;
    for (const item of rankings[day].slice(0, limit)) seen.add(item.repo.toLowerCase());
  }
  let repeated = 0;
  const projects = rankings[selectedDate];
  projects.forEach((project, index) => {
    const read = seen.has(project.repo.toLowerCase());
    if (read) repeated++;
    list.children[index].hidden = unreadOnly && read;
    list.children[index].classList.toggle('seen', read);
  });
  expanded = false;
  document.querySelector('#read-tools').hidden = false;
  unreadButton.setAttribute('aria-pressed', String(unreadOnly));
  allButton.setAttribute('aria-pressed', String(!unreadOnly));
  updateCounts(projects.length, repeated);
  fold.hidden = !unreadOnly || !repeated;
  fold.textContent = '展开已浏览的 ' + repeated + ' 个项目 ↓';
  fold.setAttribute('aria-expanded', 'false');
  status.textContent = unreadOnly && repeated === projects.length ? '当天项目已全部浏览' : '';
}

function setMode(value) {
  unreadOnly = value;
  try { localStorage.setItem(modeKey, value ? 'unread' : 'all'); } catch {}
  filterProjects();
}
unreadButton.addEventListener('click', () => setMode(true));
allButton.addEventListener('click', () => setMode(false));

function toggleSeen() {
  expanded = !expanded;
  const seen = [...list.querySelectorAll('.seen')];
  for (const row of seen) row.hidden = !expanded;
  fold.textContent = expanded ? '收起已浏览项目 ↑' : '展开已浏览的 ' + seen.length + ' 个项目 ↓';
  fold.setAttribute('aria-expanded', String(expanded));
  status.textContent = !expanded && seen.length === list.children.length ? '当天项目已全部浏览' : '';
}
fold.addEventListener('click', () => {
  toggleSeen();
  if (expanded) list.querySelector('.seen')?.scrollIntoView({block:'center'});
});
document.querySelector('.board-sidebar').addEventListener('click', event => {
  const anchor = event.target.closest('a[href^="#rank-"]');
  if (anchor && document.querySelector(anchor.hash)?.hidden) toggleSeen();
});
const readMarker = document.createElement('span');
readMarker.className = 'read-marker';
readMarker.setAttribute('role', 'status');

function displayReadState(date) {
  const read = readDays.has(date);
  const button = dateButtons.get(date);
  button.classList.toggle('is-read', read);
  button.setAttribute('aria-label', read ? date + ' 已读' : date);
  if (date === selectedDate) {
    document.querySelector('#edition').classList.toggle('is-read', read);
    readMarker.textContent = read ? '✓ 当日榜单已读' : '';
  }
}

function loadReadDays() {
  for (const date of dates) {
    try {
      const saved = localStorage.getItem(readPrefix + date);
      if (saved === '1') legacyDays.add(date);
      else legacyDays.delete(date);
      if (saved === '50') readDays.add(date);
      else readDays.delete(date);
    } catch {
      // Keep the in-memory state when browser storage is blocked.
    }
    displayReadState(date);
  }
}

const readObserver = new IntersectionObserver(entries => {
  if (!entries.some(entry => entry.isIntersecting) || document.hidden ||
      readMarker.dataset.date !== selectedDate || readMarker.getBoundingClientRect().top >= innerHeight ||
      readMarker.getBoundingClientRect().bottom <= 0) return;
  readObserver.disconnect();
  readDays.add(selectedDate);
  updateCounts(list.children.length, list.children.length);
  displayReadState(selectedDate);
  try {
    localStorage.setItem(readPrefix + selectedDate, '50');
  } catch {
    readMarker.textContent = '✓ 已读（仅本次浏览）';
  }
});
if (!favoritesView) {
  loadReadDays();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && readMarker.isConnected && !readDays.has(selectedDate)) {
      readObserver.disconnect();
      readObserver.observe(readMarker);
    }
  });
}

function render() {
  readObserver.disconnect();
  const date = selectedDate;
  const projects = favoritesView
    ? [...favorites.values()].reverse().map(project => latestProjects.get(project.repo.toLowerCase()) ?? project)
    : rankings[date];
  list.replaceChildren();
  if (favoritesView) {
    document.querySelector('#edition').textContent = '已收藏 ' + projects.length + ' 个项目';
    status.textContent = projects.length ? '' : '还没有收藏项目。可在榜单中点击星形按钮添加。';
  } else if (!date) {
    status.textContent = '榜单数据暂不可用。';
    document.querySelector('.date-control').hidden = true;
    return;
  } else {
    document.querySelector('#edition').textContent = date + ' 前 ' + projects.length + ' 名';
    const summary = document.querySelector('.daily-sum');
    summary.hidden = false;
    const total = projects.reduce((sum, project) => sum + project.stars, 0);
    summary.querySelector('strong').textContent = '+' + number.format(total);
    renderLeaders(projects);
    renderDiscovery(date, projects);
    for (const [day, button] of trendButtons) {
      button.setAttribute('aria-pressed', String(day === date));
    }
  }
  const rows = document.createDocumentFragment();
  projects.forEach((project, index) => {
    const entry = template.content.cloneNode(true);
    entry.querySelector('li').id = 'rank-' + (index + 1);
    entry.querySelector('.rank').textContent = String(index + 1);
    const link = entry.querySelector('h3 a');
    link.textContent = project.repo;
    link.href = repoUrl(project.repo);
    const fallback = project.translationPending ? '中文简介待补'
      : project.metadataStatus === 'pending' ? '项目资料待补'
      : 'GitHub 项目简介暂不可用';
    entry.querySelector('p').textContent = project.descriptionZh || fallback;
    const total = entry.querySelector('.total-stars');
    const knownTotal = Number.isSafeInteger(project.totalStars);
    total.textContent = knownTotal ? number.format(project.totalStars) : '—';
    total.setAttribute('aria-label', knownTotal ? '总计 ' + total.textContent + ' 个 Star' : '总 Star 暂不可用');
    total.title = knownTotal ? '采集时的 GitHub 总 Star' : '总 Star 暂不可用';
    const button = entry.querySelector('.favorite');
    updateButton(button, project);
    button.addEventListener('click', () => {
      const key = project.repo.toLowerCase();
      const next = new Map(favorites);
      if (next.has(key)) next.delete(key);
      else next.set(key, project);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next.values()]));
        storageStatus.hidden = true;
      } catch {
        storageStatus.textContent = '无法保存收藏，请检查浏览器的存储设置。';
        storageStatus.hidden = false;
        return;
      }
      favorites = next;
      if (favoritesView) {
        render();
        const remaining = list.querySelectorAll('.favorite');
        (remaining[Math.min(index, remaining.length - 1)] ?? document.querySelector('#nav-ranking')).focus();
      } else {
        updateButton(button, project);
        if (motion.matches && next.has(key)) {
          button.animate([
            {boxShadow: '0 0 0 0 #f5c56b88'},
            {boxShadow: '0 0 0 8px #f5c56b00'}
          ], {duration: 360, easing: 'ease-out'});
        }
      }
    });
    const stars = entry.querySelector('.stars');
    stars.textContent = '+' + number.format(project.stars);
    stars.setAttribute('aria-label', '新增 ' + project.stars + ' 个 Star');
    for (const screenshot of project.screenshots) {
      const imageLink = document.createElement('a');
      imageLink.href = screenshot.url;
      imageLink.target = '_blank';
      imageLink.rel = 'noopener noreferrer';
      const image = document.createElement('img');
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.alt = screenshot.alt;
      image.addEventListener('error', () => imageLink.remove(), {once:true});
      image.src = screenshot.url;
      imageLink.append(image);
      entry.querySelector('.screens').append(imageLink);
    }
    rows.append(entry);
  });
  list.append(rows);
  if (!favoritesView && projects.length) {
    readMarker.dataset.date = date;
    list.after(readMarker);
    filterProjects();
    displayReadState(date);
    if (!readDays.has(date)) readObserver.observe(readMarker);
  }
}

window.addEventListener('storage', event => {
  if (!favoritesView && (!event.key || event.key.startsWith(readPrefix))) {
    loadReadDays();
    if (selectedDate) filterProjects();
  }
  if (event.key !== storageKey && event.key !== null) return;
  favorites = readFavorites();
  render();
});

function selectDate(date, behavior = 'instant') {
  stopCoast();
  const previous = dateButtons.get(selectedDate);
  dateButtons.get(selectedDate)?.setAttribute('aria-pressed', 'false');
  selectedDate = date;
  dateButtons.get(date).setAttribute('aria-pressed', 'true');
  revealDate(behavior);
  const current = dateButtons.get(date);
  if (motion.matches && previous && previous !== current) {
    const offset = Math.max(-rail.clientWidth, Math.min(rail.clientWidth, previous.offsetLeft - current.offsetLeft));
    rail.querySelector('.date-glint')?.remove();
    const glint = document.createElement('i');
    glint.className = 'date-glint';
    glint.setAttribute('aria-hidden','true');
    glint.style.left = current.offsetLeft + 'px';
    glint.style.width = current.offsetWidth + 'px';
    rail.append(glint);
    glint.animate([{transform:'translateX(' + offset + 'px)'}, {transform:'translateX(0)'}],
      {duration:360, easing:'cubic-bezier(.2,.8,.2,1)'}).onfinish = () => glint.remove();
  }
  const url = new URL(location.href);
  url.searchParams.set('date', date);
  url.hash = '';
  history.replaceState(null, '', url);
  render();
  if (motion.matches) {
    list.animate([
      {opacity: .55, transform: 'translateY(6px)'},
      {opacity: 1, transform: 'translateY(0)'}
    ], {duration: 220, easing: 'ease-out'});
  }
}
render();

function drawPointerEffect(event, className) {
  const mark = document.createElement('span');
  mark.className = className;
  mark.setAttribute('aria-hidden', 'true');
  mark.style.left = event.clientX + 'px';
  mark.style.top = event.clientY + 'px';
  mark.addEventListener('animationend', () => mark.remove(), {once: true});
  document.body.append(mark);
  return mark;
}

document.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  const burst = drawPointerEffect(event, 'pointer-burst');
  for (let index = 0; index < 12; index++) {
    const angle = index * Math.PI / 6;
    const distance = 26 + (index % 3) * 10;
    const spark = document.createElement('i');
    spark.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
    spark.style.setProperty('--dy', Math.sin(angle) * distance + 'px');
    burst.append(spark);
  }
});

let previousPointer;
document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse') return;
  const previous = previousPointer;
  if (previous && event.timeStamp - previous.timeStamp < 12) return;
  previousPointer = event;
  if (!previous || event.timeStamp - previous.timeStamp > 150) return;
  const dx = event.clientX - previous.clientX;
  const dy = event.clientY - previous.clientY;
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const segment = drawPointerEffect(previous, 'pointer-trail');
  segment.style.width = distance + 3 + 'px';
  segment.style.setProperty('--angle', Math.atan2(dy, dx) + 'rad');
}, {passive: true});
document.addEventListener('pointerleave', () => { previousPointer = undefined; });

// Draw only the hovered row. Line segments follow the perimeter through each corner.
let lightFrame;
let activeLight;
function animateRowLight(canvas) {
  cancelAnimationFrame(lightFrame);
  activeLight = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const start = performance.now();
  function draw(now) {
    if (!canvas.isConnected || !canvas.parentElement.matches(':hover')) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const w = width - 8, h = height - 8;
    if (w <= 0 || h <= 0) return;
    const lap = 2 * (w + h);
    const tail = Math.min(225, lap * .24);
    const head = tail + (now - start) * lap / (motion.matches ? 5500 : 7500);
    function point(distance) {
      const d = distance % lap;
      if (d <= w) return [4 + d, 4];
      if (d <= w + h) return [4 + w, 4 + d - w];
      if (d <= 2*w + h) return [4 + 2*w + h - d, 4 + h];
      return [4, 4 + lap - d];
    }
    const steps = Math.ceil(tail / 3);
    ctx.lineCap = 'round';
    let prev = point(head - tail);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const next = point(head - tail + tail * t);
      const color = 'hsla(' + (318 - 135*t*t) + ',100%,' + (57 + 18*t) + '%,' + t + ')';
      ctx.shadowColor = color;
      ctx.shadowBlur = 5 * scale;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 + 3*t;
      ctx.beginPath();
      ctx.moveTo(...prev);
      ctx.lineTo(...next);
      ctx.stroke();
      prev = next;
    }
    lightFrame = requestAnimationFrame(draw);
  }
  draw(start);
}
list.addEventListener('pointerover', event => {
  const row = event.target.closest('li');
  const canvas = row?.querySelector('.row-light');
  if (event.pointerType !== 'touch' && canvas && activeLight !== canvas) animateRowLight(canvas);
});
list.addEventListener('pointerout', event => {
  const row = event.target.closest('li');
  if (row && !row.contains(event.relatedTarget)) {
    cancelAnimationFrame(lightFrame);
    activeLight = null;
  }
});

const skyline = document.querySelector('.skyline');
const intro = document.querySelector('.intro');
let targetX = 0;
let targetY = 0;
let skyFrame;
let visible = false;
intro.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse') return;
  const bounds = intro.getBoundingClientRect();
  targetX = 2 * (event.clientX - bounds.left) / bounds.width - 1;
  targetY = 2 * (event.clientY - bounds.top) / bounds.height - 1;
});
intro.addEventListener('pointerleave', () => {
  targetX = 0;
  targetY = 0;
});

function paintSkyline() {
  cancelAnimationFrame(skyFrame);
  if (!visible) return;
  const screen = skyline.getContext('2d');
  if (!screen) return;
  const width = skyline.clientWidth;
  const height = skyline.clientHeight;
  const scale = Math.min(devicePixelRatio, 2);
  skyline.width = width * scale;
  skyline.height = height * scale;
  screen.scale(scale, scale);
  // Cache the detailed skyline and sky separately for depth on pointer movement.
  function layerContext() {
    const layer = document.createElement('canvas');
    layer.width = skyline.width;
    layer.height = skyline.height;
    const context = layer.getContext('2d');
    context.scale(scale, scale);
    return context;
  }
  const sky = layerContext();
  const city = layerContext();
  const lights = [];
  let ctx = sky;
  let seed = 28;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const mobile = width < 650;
  const x = width * (mobile ? .77 : .75);
  const y = height * .48;
  const radius = Math.min(height * .44, width * (mobile ? .116 : .19));
  const haze = ctx.createRadialGradient(x,y,0,x,y,radius * 2.1);
  haze.addColorStop(0,'#ff4854');
  haze.addColorStop(.44,'#d21c7480');
  haze.addColorStop(1,'#44187600');
  ctx.fillStyle = haze;
  ctx.fillRect(0,0,width,height);
  for (let i = 0; i < width / 5; i++) {
    ctx.fillStyle = i % 3 ? '#c2caff99' : '#71faff';
    ctx.fillRect(random()*width, random()*height, random()*2, 1);
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI*2);
  ctx.clip();
  const sun = ctx.createLinearGradient(0,y-radius,0,y+radius);
  sun.addColorStop(0,'#fff877');
  sun.addColorStop(.35,'#ff9949');
  sun.addColorStop(.76,'#ff2386');
  sun.addColorStop(1,'#b525df');
  ctx.fillStyle = sun;
  for (let i=0; i<26; i++) {
    const step = radius*2/26;
    ctx.fillRect(x-radius, y-radius+i*step, radius*2, step*(1.1-i/42));
  }
  ctx.restore();
  ctx = city;
  for (let layer=0; layer<3; layer++) {
    for (let left=0; left<width;) {
      const size = 9 + random()*(19+layer*10);
      const valley = Math.min(1, Math.abs(left-x)/(radius*1.6));
      const top = height*(.74 + layer*.1 - random()*(.17 + valley*.42));
      ctx.fillStyle = ['#411948','#201436','#090e21'][layer];
      ctx.fillRect(left,top,size,height-top);
      ctx.fillRect(left+size*.17,top-5,size*.66,6);
      if (random()>.64) {
        ctx.fillRect(left+size*.4,top-25,1,26);
        ctx.fillStyle='#ff578b';
        ctx.fillRect(left+size*.4,top-26,2,2);
      }
      ctx.fillStyle = random()>.5 ? '#ff4dae' : '#34e4ff';
      if (layer && random()>.6) ctx.fillRect(left+1,top,2,random()*50);
      for (let line=top+6; line<height; line+=6) {
        for(let col=left+4; col<left+size-3; col+=5) {
          if (random() > .79) {
            ctx.fillRect(col,line,2,1.5);
          } else if (layer === 2 && Math.random() < .09) {
            lights.push({col, line, phase:Math.random()*6.28, speed:1+Math.random()*3});
          }
        }
      }
      left += size+1;
    }
  }
  let dx = 0;
  let dy = 0;
  let last = 0;
  function frame(now) {
    skyFrame = requestAnimationFrame(frame);
    if (now - last < 32) return;
    last = now;
    const time = now / 1000;
    dx += (targetX - dx) * .13;
    dy += (targetY - dy) * .13;
    screen.clearRect(0,0,width,height);
    screen.drawImage(sky.canvas,dx*4,dy*3 + Math.sin(time*.55)*5,width,height);
    screen.save();
    screen.translate(-dx*11-12, -dy*4-5);
    screen.scale((width+24)/width,(height+10)/height);
    screen.drawImage(city.canvas,0,0,width,height);
    for (const light of lights) {
      const glow = Math.sin(time*light.speed + light.phase);
      if (glow < .35) continue;
      screen.globalAlpha = (glow-.35)/.65;
      screen.fillStyle = light.phase < 3 ? '#66ffff' : '#ff80bf';
      screen.fillRect(light.col,light.line,2.5,2);
    }
    screen.restore();
    screen.save();
    screen.translate(x+dx*9,y+dy*6);
    screen.rotate(-.28);
    screen.scale(radius/100,radius/100);
    screen.strokeStyle='#9afaff';
    screen.lineWidth=1.3;
    screen.shadowColor='#1ceaff';
    screen.shadowBlur=8*scale;
    screen.beginPath();
    screen.ellipse(0,0,170,31,0,0,Math.PI*2);
    screen.stroke();
    const angle = time*Math.PI/10;
    screen.translate(170*Math.cos(angle),31*Math.sin(angle));
    screen.fillStyle='#eaffff';
    screen.beginPath();
    for (let i=0;i<8;i++) {
      const a = i*Math.PI/4;
      const length = i%2 ? 4 : 17;
      screen.lineTo(Math.cos(a)*length,Math.sin(a)*length);
    }
    screen.fill();
    screen.restore();
  }
  skyFrame = requestAnimationFrame(frame);
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  paintSkyline();
}).observe(skyline);
new ResizeObserver(paintSkyline).observe(skyline);

if (!favoritesView) {
  const sidebar = document.querySelector('.board-sidebar');
  new ResizeObserver(([entry]) => {
    sidebar.style.setProperty('--sidebar-height', entry.contentRect.height + 'px');
  }).observe(sidebar);
}
