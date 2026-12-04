import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'AGY Token Shower', version: '1.0.0' }, {});

let currentStats = null;
let selectedYear = new Date().getFullYear();

const loadingEl = document.getElementById('loading');
const dashboardEl = document.getElementById('dashboard');
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const yearSelect = document.getElementById('year-select');
const readoutEl = document.getElementById('readout');

function fmtTokens(n) {
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString('zh-CN');
}

function fmtExact(n) {
  return Math.round(n).toLocaleString('zh-CN');
}

function fmtHitRate(rate) {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return '-';
  return `${(rate * 100).toFixed(1)}%`;
}

function fmtDuration(ms) {
  if (!ms || ms <= 0) return '0 分';
  const totalMin = Math.max(1, Math.round(ms / 60000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} 分`;
  if (mins === 0) return `${hours} 小时`;
  return `${hours} 小时 ${mins} 分`;
}

function toLocalDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeThresholds(values) {
  const nonZero = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (nonZero.length === 0) return [1, 2, 3, 4];
  const pick = (q) => nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * q))];
  const t1 = pick(0.25);
  const t2 = Math.max(t1 + 1, pick(0.5));
  const t3 = Math.max(t2 + 1, pick(0.75));
  return [t1, t2, t3];
}

function levelOf(val, thresholds) {
  if (val <= 0) return 0;
  if (val <= thresholds[0]) return 1;
  if (val <= thresholds[1]) return 2;
  if (val <= thresholds[2]) return 3;
  return 4;
}

function buildYearDays(year, dailyMap) {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const gridStart = new Date(jan1);
  gridStart.setDate(jan1.getDate() - jan1.getDay());
  const gridEnd = new Date(dec31);
  gridEnd.setDate(dec31.getDate() + (6 - dec31.getDay()));

  const todayKey = toLocalDateKey(new Date());
  const days = [];
  for (let cur = new Date(gridStart); cur <= gridEnd; cur.setDate(cur.getDate() + 1)) {
    const key = toLocalDateKey(cur);
    const inYear = cur.getFullYear() === year;
    const isFuture = key > todayKey;
    const entry = dailyMap.get(key) || {
      date: key,
      input: 0,
      cache: 0,
      output: 0,
      total: 0,
      calls: 0,
      cacheHitRate: null,
    };
    days.push({
      ...entry,
      dateObj: new Date(cur),
      inYear,
      isFuture,
    });
  }
  return days;
}

function renderDailyHeatmap(yearDays) {
  const gridEl = document.getElementById('heatmap-grid');
  const monthsEl = document.getElementById('months-row');
  const scrollWrap = document.getElementById('view-daily');
  gridEl.innerHTML = '';
  monthsEl.innerHTML = '';

  const yearValues = yearDays.filter((d) => d.inYear && d.total > 0).map((d) => d.total);
  const thresholds = computeThresholds(yearValues);
  const colStepPx = 13.5;
  const totalCols = Math.ceil(yearDays.length / 7);
  monthsEl.style.width = `${totalCols * colStepPx}px`;

  const seenMonths = new Set();
  let lastActiveCol = totalCols - 1;

  yearDays.forEach((day, idx) => {
    const col = Math.floor(idx / 7);
    if (day.inYear && day.dateObj.getDate() === 1) {
      const m = day.dateObj.getMonth();
      if (!seenMonths.has(m)) {
        seenMonths.add(m);
        const span = document.createElement('span');
        span.className = 'month-label';
        span.textContent = `${m + 1}月`;
        span.style.left = `${col * colStepPx}px`;
        monthsEl.appendChild(span);
      }
    }
    if (day.total > 0) {
      lastActiveCol = col;
    }

    const dot = document.createElement('button');
    dot.type = 'button';
    const lvl = day.inYear ? levelOf(day.total, thresholds) : 0;
    const classes = ['dot'];
    if (!day.inYear) classes.push('outside');
    else if (day.isFuture && day.total === 0) classes.push('future');
    else if (lvl > 0) classes.push(`l${lvl}`);

    dot.className = classes.join(' ');
    dot.setAttribute('aria-label', `${day.date} ${fmtTokens(day.total)}`);

    if (day.inYear) {
      const updateReadout = () => {
        if (day.total === 0) {
          readoutEl.textContent = day.isFuture
            ? `${day.date} · 未来日期`
            : `${day.date} · 无 Token 消耗记录`;
        } else {
          readoutEl.textContent = `${day.date} · 合计 ${fmtTokens(day.total)} · 缓存命中率 ${fmtHitRate(day.cacheHitRate)}（Input ${fmtTokens(day.input)} / Cache ${fmtTokens(day.cache)} / Output ${fmtTokens(day.output)} · ${day.calls} 次）`;
        }
      };
      dot.addEventListener('mouseenter', updateReadout);
      dot.addEventListener('click', () => {
        gridEl.querySelectorAll('.dot.selected').forEach((el) => el.classList.remove('selected'));
        dot.classList.add('selected');
        updateReadout();
      });
    }
    gridEl.appendChild(dot);
  });

  requestAnimationFrame(() => {
    const targetX = Math.max(0, (lastActiveCol + 3) * colStepPx - scrollWrap.clientWidth + 24);
    scrollWrap.scrollLeft = targetX;
  });
}

function renderAll() {
  if (!currentStats) return;
  const s = currentStats;

  loadingEl.classList.add('hidden');
  dashboardEl.classList.remove('hidden');

  document.getElementById('user-name').textContent = s.username || 'Antigravity User';
  document.getElementById('user-sub').textContent = `@Antigravity · ${s.conversationCount} 个本地对话 · ${fmtExact(s.totalCalls)} 次模型调用`;

  if (s.years && s.years.length > 0) {
    if (!s.years.includes(selectedYear)) {
      selectedYear = s.years[0];
    }
    if (s.years.length > 1) {
      yearSelect.classList.remove('hidden');
      yearSelect.innerHTML = s.years
        .map((y) => `<option value="${y}"${y === selectedYear ? ' selected' : ''}>${y}年</option>`)
        .join('');
    } else {
      yearSelect.classList.add('hidden');
    }
  }

  document.getElementById('kpi-total').textContent = fmtTokens(s.totalTokens);
  document.getElementById('kpi-peak').textContent = fmtTokens(s.peakDayTokens);
  document.getElementById('kpi-duration').textContent = fmtDuration(s.longestTaskMs);
  document.getElementById('kpi-max-streak').textContent = `${s.longestStreakDays} 天`;
  document.getElementById('kpi-cur-streak').textContent = `${s.currentStreakDays} 天`;

  readoutEl.textContent = s.today && s.today.total > 0
    ? `今天 (${s.today.date}) · 合计 ${fmtTokens(s.today.total)} · 缓存命中率 ${fmtHitRate(s.today.cacheHitRate)}（Input ${fmtTokens(s.today.input)} / Cache ${fmtTokens(s.today.cache)} / Output ${fmtTokens(s.today.output)}）`
    : `今天 (${toLocalDateKey(new Date())}) · 暂无新增记录，悬停圆点查看历史明细`;

  document.getElementById('kpi-card-total').onmouseenter = () => {
    readoutEl.textContent = `总计 ${fmtExact(s.totalTokens)} Tokens · 缓存命中率 ${fmtHitRate(s.cacheHitRate)}（Input ${fmtTokens(s.totalInput)} / Cache ${fmtTokens(s.totalCache)} / Output ${fmtTokens(s.totalOutput)}）`;
  };
  document.getElementById('kpi-card-peak').onmouseenter = () => {
    readoutEl.textContent = s.peakDayDate
      ? `单日最高：${s.peakDayDate} · ${fmtExact(s.peakDayTokens)} Tokens`
      : '暂无峰值记录';
  };
  document.getElementById('kpi-card-duration').onmouseenter = () => {
    readoutEl.textContent = `单会话活跃累计最久：${fmtDuration(s.longestTaskMs)}（按间隔 ≤ 15 分钟连续步骤计算）`;
  };
  document.getElementById('kpi-card-max-streak').onmouseenter = () => {
    readoutEl.textContent = `历史最长连续活跃 ${s.longestStreakDays} 天`;
  };
  document.getElementById('kpi-card-cur-streak').onmouseenter = () => {
    readoutEl.textContent = `当前连续活跃 ${s.currentStreakDays} 天`;
  };

  const dailyMap = new Map((s.daily || []).map((d) => [d.date, d]));
  renderDailyHeatmap(buildYearDays(selectedYear, dailyMap));

  // Cache hit badge + today + composition
  const badgeEl = document.getElementById('cache-hit-badge');
  badgeEl.textContent = `总缓存命中率 ${fmtHitRate(s.cacheHitRate)}`;
  badgeEl.title = `计算公式：Cache Read (${fmtExact(s.totalCache)}) / (Uncached Input ${fmtExact(s.totalInput)} + Cache Read ${fmtExact(s.totalCache)})`;

  const todaySummaryEl = document.getElementById('today-summary');
  todaySummaryEl.textContent = s.today && s.today.total > 0
    ? `今日 ${fmtTokens(s.today.total)}（命中 ${fmtHitRate(s.today.cacheHitRate)}）`
    : '今日暂无记录';

  const compPills = document.getElementById('composition-pills');
  const tot = Math.max(1, s.totalTokens);
  const pct = (v) => `${((v / tot) * 100).toFixed(1)}%`;
  compPills.innerHTML = `
    <span>Input <strong>${fmtTokens(s.totalInput)}</strong> (${pct(s.totalInput)})</span>
    <span>Cache <strong>${fmtTokens(s.totalCache)}</strong> (${pct(s.totalCache)})</span>
    <span>Output <strong>${fmtTokens(s.totalOutput)}</strong> (${pct(s.totalOutput)})</span>
  `;

  // Top models breakdown
  const modelsEl = document.getElementById('models-list');
  modelsEl.innerHTML = '';
  const topModels = (s.models || []).slice(0, 6);
  const maxModel = topModels[0]?.total || 1;
  topModels.forEach((m) => {
    const row = document.createElement('div');
    row.className = 'model-row';
    const wPct = Math.max(3, Math.round((m.total / maxModel) * 100));
    const tip = m.label === '上下文压缩 (Checkpoint)'
      ? '长对话上下文接近上限时，系统自动总结/压缩历史产生的模型调用'
      : (m.id || m.label);
    const hitStr = m.cacheHitRate !== null && m.cacheHitRate !== undefined
      ? `<span class="model-hit">· 命中 ${fmtHitRate(m.cacheHitRate)}</span>`
      : '';
    row.innerHTML = `
      <div class="model-name" title="${tip}">${m.label}</div>
      <div class="model-bar-bg"><div class="model-bar-fill" style="width:${wPct}%"></div></div>
      <div class="model-val">${fmtTokens(m.total)} (${((m.total / tot) * 100).toFixed(1)}%)${hitStr}</div>
    `;
    modelsEl.appendChild(row);
  });
}

yearSelect.addEventListener('change', () => {
  selectedYear = Number(yearSelect.value);
  renderAll();
});

async function refreshStats() {
  const caps = app.getHostCapabilities();
  if (!caps?.serverTools) return;
  refreshBtn.disabled = true;
  refreshIcon.classList.add('spin');
  try {
    const res = await app.callServerTool({
      name: 'refresh_token_usage',
      arguments: {},
    });
    if (res?.structuredContent) {
      currentStats = res.structuredContent;
      renderAll();
    }
  } catch (err) {
    readoutEl.textContent = `刷新失败：${err?.message || err}`;
  } finally {
    refreshBtn.disabled = false;
    refreshIcon.classList.remove('spin');
  }
}

refreshBtn.addEventListener('click', refreshStats);

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

app.ontoolinput = () => {
  if (!currentStats) {
    loadingEl.textContent = '正在扫描本机 Token 记录…';
  }
};

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    currentStats = result.structuredContent;
    renderAll();
  }
};

app.ontoolcancelled = () => {
  if (!currentStats) {
    loadingEl.textContent = '请求已取消，可点击重试。';
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function init() {
  try {
    await app.connect();
    applyHostContext(app.getHostContext());
    setTimeout(() => {
      if (!currentStats) {
        refreshStats();
      }
    }, 350);
  } catch (err) {
    loadingEl.textContent = `连接宿主失败：${err?.message || err}`;
  }
}

init();
