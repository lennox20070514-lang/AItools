import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ACTIVE_GAP_MS = 15 * 60 * 1000;

/**
 * Format a Date object into local calendar YYYY-MM-DD.
 * @param {Date} date
 * @returns {string}
 */
export function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolve default Antigravity brain log directories on the current machine.
 * @returns {string[]}
 */
export function getDefaultBrainDirs() {
  const home = os.homedir();
  const candidates = [
    path.join(home, '.gemini', 'antigravity', 'brain'),
    path.join(home, '.gemini', 'antigravity-cli', 'brain'),
    path.join(home, '.gemini', 'antigravity-ide', 'brain'),
  ];
  const envDir = process.env.AGY_BRAIN_DIR;
  if (envDir) {
    for (const part of envDir.split(path.delimiter)) {
      const trimmed = part.trim();
      if (trimmed) candidates.unshift(trimmed);
    }
  }
  const seen = new Set();
  const existing = [];
  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    if (!seen.has(resolved) && fs.existsSync(resolved)) {
      seen.add(resolved);
      existing.push(resolved);
    }
  }
  return existing;
}

/**
 * Find all transcript.jsonl files inside the given brain directories.
 * @param {string[]} brainDirs
 * @returns {Array<{ conversationId: string, filePath: string }>}
 */
export function findTranscriptFiles(brainDirs) {
  const results = [];
  for (const brainDir of brainDirs) {
    let entries;
    try {
      entries = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const transcriptPath = path.join(
        brainDir,
        entry.name,
        '.system_generated',
        'logs',
        'transcript.jsonl',
      );
      if (fs.existsSync(transcriptPath)) {
        results.push({ conversationId: entry.name, filePath: transcriptPath });
      }
    }
  }
  return results;
}

/**
 * Compute cache hit rate = cache_read / (uncached_input + cache_read).
 * Returns null when there are no input tokens.
 * @param {number} input
 * @param {number} cache
 * @returns {number | null}
 */
export function computeCacheHitRate(input, cache) {
  const totalInput = input + cache;
  if (totalInput <= 0) return null;
  return cache / totalInput;
}

/**
 * Convert raw model identifier and step type into a readable label.
 * @param {string | null | undefined} rawModel
 * @param {string | null | undefined} stepType
 * @returns {{ key: string, label: string }}
 */
export function resolveModelGroup(rawModel, stepType) {
  if (!rawModel) {
    if (stepType === 'CHECKPOINT') {
      return { key: '__checkpoint__', label: '上下文压缩 (Checkpoint)' };
    }
    return { key: '__unlabeled__', label: '历史模型 (未记录型号)' };
  }
  const label = rawModel
    .split('-')
    .map((part) => {
      if (/^\d+$/.test(part)) return part;
      if (part === 'xhigh') return 'XHigh';
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
  return { key: rawModel, label };
}

/**
 * Parse a single transcript.jsonl file, deduplicating by (step_index, type).
 * @param {string} filePath
 * @returns {{ events: Array<object>, activeDurationMs: number }}
 */
export function parseTranscriptFile(filePath) {
  let content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch {
    return { events: [], activeDurationMs: 0 };
  }

  const deduped = new Map();
  const timestamps = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }

    if (typeof obj.created_at === 'string') {
      const ms = Date.parse(obj.created_at);
      if (!Number.isNaN(ms)) {
        timestamps.push(ms);
      }
    }

    const hasTokens =
      obj.input_tokens !== undefined ||
      obj.cache_read_tokens !== undefined ||
      obj.output_tokens !== undefined;

    if (!hasTokens) continue;

    const input = Math.max(0, Number(obj.input_tokens) || 0);
    const cache = Math.max(0, Number(obj.cache_read_tokens) || 0);
    const output = Math.max(0, Number(obj.output_tokens) || 0);
    const total = input + cache + output;
    if (total === 0) continue;

    const stepKey =
      obj.step_index !== undefined && obj.step_index !== null
        ? `${obj.step_index}:${obj.type || ''}`
        : `line:${i}`;

    const prev = deduped.get(stepKey);
    if (!prev || total >= prev.total) {
      deduped.set(stepKey, {
        createdAt: obj.created_at || null,
        model: obj.model || null,
        type: obj.type || 'UNKNOWN',
        input,
        cache,
        output,
        total,
      });
    }
  }

  timestamps.sort((a, b) => a - b);
  let activeDurationMs = 0;
  for (let i = 1; i < timestamps.length; i++) {
    const diff = timestamps[i] - timestamps[i - 1];
    if (diff > 0 && diff <= ACTIVE_GAP_MS) {
      activeDurationMs += diff;
    }
  }

  return {
    events: Array.from(deduped.values()),
    activeDurationMs,
  };
}

/**
 * Compute longest and current day streaks from sorted YYYY-MM-DD strings.
 * @param {string[]} sortedActiveDates
 * @param {Date} now
 * @returns {{ longestStreakDays: number, currentStreakDays: number }}
 */
export function computeStreaks(sortedActiveDates, now = new Date()) {
  if (sortedActiveDates.length === 0) {
    return { longestStreakDays: 0, currentStreakDays: 0 };
  }

  const dayNumbers = sortedActiveDates.map((key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  });

  let longest = 1;
  let run = 1;
  for (let i = 1; i < dayNumbers.length; i++) {
    if (dayNumbers[i] === dayNumbers[i - 1] + 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (dayNumbers[i] > dayNumbers[i - 1] + 1) {
      run = 1;
    }
  }

  const activeSet = new Set(dayNumbers);
  const todayUtcDay = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000,
  );

  let cursor = activeSet.has(todayUtcDay)
    ? todayUtcDay
    : activeSet.has(todayUtcDay - 1)
      ? todayUtcDay - 1
      : null;

  let current = 0;
  if (cursor !== null) {
    while (activeSet.has(cursor)) {
      current += 1;
      cursor -= 1;
    }
  }

  return { longestStreakDays: longest, currentStreakDays: current };
}

/**
 * Aggregate Antigravity token consumption across all local transcripts.
 * @param {{ brainDirs?: string[], now?: Date }} [options]
 * @returns {object}
 */
export function collectTokenStats(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const brainDirs = options.brainDirs ?? getDefaultBrainDirs();
  const files = findTranscriptFiles(brainDirs);

  const dailyMap = new Map();
  const modelMap = new Map();

  let totalInput = 0;
  let totalCache = 0;
  let totalOutput = 0;
  let totalCalls = 0;
  let longestTaskMs = 0;
  let longestTaskConversationId = null;

  for (const { conversationId, filePath } of files) {
    const { events, activeDurationMs } = parseTranscriptFile(filePath);
    if (activeDurationMs > longestTaskMs) {
      longestTaskMs = activeDurationMs;
      longestTaskConversationId = conversationId;
    }

    for (const ev of events) {
      totalInput += ev.input;
      totalCache += ev.cache;
      totalOutput += ev.output;
      totalCalls += 1;

      const { key: modelKey, label: modelLabel } = resolveModelGroup(
        ev.model,
        ev.type,
      );
      let mEntry = modelMap.get(modelKey);
      if (!mEntry) {
        mEntry = {
          id: ev.model || null,
          label: modelLabel,
          input: 0,
          cache: 0,
          output: 0,
          total: 0,
          calls: 0,
        };
        modelMap.set(modelKey, mEntry);
      }
      mEntry.input += ev.input;
      mEntry.cache += ev.cache;
      mEntry.output += ev.output;
      mEntry.total += ev.total;
      mEntry.calls += 1;

      if (!ev.createdAt) continue;
      const dt = new Date(ev.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const dateKey = toLocalDateKey(dt);

      let dEntry = dailyMap.get(dateKey);
      if (!dEntry) {
        dEntry = {
          date: dateKey,
          input: 0,
          cache: 0,
          output: 0,
          total: 0,
          calls: 0,
        };
        dailyMap.set(dateKey, dEntry);
      }
      dEntry.input += ev.input;
      dEntry.cache += ev.cache;
      dEntry.output += ev.output;
      dEntry.total += ev.total;
      dEntry.calls += 1;
    }
  }

  const dailyList = Array.from(dailyMap.values())
    .map((d) => ({
      ...d,
      cacheHitRate: computeCacheHitRate(d.input, d.cache),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const activeDates = dailyList.filter((d) => d.total > 0).map((d) => d.date);

  let peakDayTokens = 0;
  let peakDayDate = null;
  for (const d of dailyList) {
    if (d.total > peakDayTokens) {
      peakDayTokens = d.total;
      peakDayDate = d.date;
    }
  }

  const { longestStreakDays, currentStreakDays } = computeStreaks(
    activeDates,
    now,
  );

  const todayKey = toLocalDateKey(now);
  const rawToday = dailyMap.get(todayKey) || {
    date: todayKey,
    input: 0,
    cache: 0,
    output: 0,
    total: 0,
    calls: 0,
  };
  const todayStats = {
    ...rawToday,
    cacheHitRate: computeCacheHitRate(rawToday.input, rawToday.cache),
  };

  const models = Array.from(modelMap.values())
    .map((m) => ({
      ...m,
      cacheHitRate: computeCacheHitRate(m.input, m.cache),
    }))
    .sort((a, b) => b.total - a.total);
  const yearsSet = new Set([now.getFullYear()]);
  for (const d of dailyList) {
    yearsSet.add(Number(d.date.slice(0, 4)));
  }

  let username = 'Antigravity User';
  try {
    username = os.userInfo().username || username;
  } catch {
    // ignore
  }

  return {
    generatedAt: now.toISOString(),
    username,
    conversationCount: files.length,
    totalTokens: totalInput + totalCache + totalOutput,
    totalInput,
    totalCache,
    totalOutput,
    totalCalls,
    cacheHitRate: computeCacheHitRate(totalInput, totalCache),
    peakDayTokens,
    peakDayDate,
    longestTaskMs,
    longestTaskConversationId,
    longestStreakDays,
    currentStreakDays,
    today: todayStats,
    years: Array.from(yearsSet).sort((a, b) => b - a),
    daily: dailyList,
    models,
  };
}
