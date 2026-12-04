import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from '@modelcontextprotocol/ext-apps/server';
import { collectTokenStats } from './stats.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://agy-token-shower/app.html';
const DEFAULT_HTML_PATH = path.resolve(__dirname, '..', 'dist', 'app.html');

function readAppHtml() {
  const htmlPath = process.env.AGY_TOKEN_SHOWER_HTML || DEFAULT_HTML_PATH;
  return fs.readFileSync(htmlPath, 'utf8');
}

function formatSummaryText(stats) {
  const fmt = (n) => {
    if (n >= 1e8) return `${(n / 1e8).toFixed(1)}亿`;
    if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
    return String(n);
  };
  const hit =
    stats.cacheHitRate !== null && stats.cacheHitRate !== undefined
      ? `${(stats.cacheHitRate * 100).toFixed(1)}%`
      : '-';
  return [
    `Antigravity 本地 Token 统计（${stats.conversationCount} 个对话）：`,
    `- 累计 Token 数：${fmt(stats.totalTokens)}（Input ${fmt(stats.totalInput)} / Cache ${fmt(stats.totalCache)} / Output ${fmt(stats.totalOutput)}，缓存命中率 ${hit}）`,
    `- 单日峰值：${stats.peakDayDate || '-'}（${fmt(stats.peakDayTokens)}）`,
    `- 最长连续天数：${stats.longestStreakDays} 天，当前连续天数：${stats.currentStreakDays} 天`,
    `- 今日消耗：${fmt(stats.today?.total || 0)}`,
  ].join('\n');
}

const server = new McpServer({
  name: 'agy-token-shower',
  version: '1.0.0',
});

registerAppResource(
  server,
  'AGY Token Shower View',
  APP_URI,
  {
    description: 'ChatGPT-style Antigravity local token consumption panel',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: readAppHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }),
);

registerAppTool(
  server,
  'open_token_usage',
  {
    title: 'Token 消耗',
    description:
      'Open an interactive ChatGPT-style panel showing Antigravity daily/weekly/cumulative token activity, cache hit rate, and model breakdown from local logs.',
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [{ type: 'aux_pane', title: 'Token 消耗' }],
      },
    },
  },
  async () => {
    const stats = collectTokenStats();
    return {
      content: [{ type: 'text', text: formatSummaryText(stats) }],
      structuredContent: stats,
    };
  },
);

registerAppTool(
  server,
  'refresh_token_usage',
  {
    title: 'Refresh Token Usage',
    description: 'Re-scan local Antigravity transcript logs and return fresh token statistics.',
    _meta: {
      ui: {
        resourceUri: APP_URI,
        visibility: ['app'],
      },
    },
  },
  async () => {
    const stats = collectTokenStats();
    return {
      content: [{ type: 'text', text: formatSummaryText(stats) }],
      structuredContent: stats,
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
