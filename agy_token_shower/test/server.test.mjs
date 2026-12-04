import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(__dirname, '..', 'src', 'server.mjs');

test('MCP server exposes MCP App resource, aux_pane tool, and live token stats', async () => {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [serverPath],
  });
  const client = new Client({ name: 'test-client', version: '1.0.0' }, {});

  try {
    await client.connect(transport);

    const toolsRes = await client.listTools();
    const openTool = toolsRes.tools.find((t) => t.name === 'open_token_usage');
    const refreshTool = toolsRes.tools.find((t) => t.name === 'refresh_token_usage');
    assert.ok(openTool, 'open_token_usage should be registered');
    assert.ok(refreshTool, 'refresh_token_usage should be registered');
    assert.equal(openTool._meta?.ui?.resourceUri, 'ui://agy-token-shower/app.html');
    assert.deepEqual(openTool._meta?.['com.google.antigravity/ui']?.entrypoints, [
      { type: 'aux_pane', title: 'Token 消耗' },
    ]);
    assert.deepEqual(refreshTool._meta?.ui?.visibility, ['app']);

    const resourcesRes = await client.listResources();
    const appRes = resourcesRes.resources.find((r) => r.uri === 'ui://agy-token-shower/app.html');
    assert.ok(appRes, 'UI resource should be listed');

    const readRes = await client.readResource({ uri: 'ui://agy-token-shower/app.html' });
    assert.equal(readRes.contents.length, 1);
    assert.equal(readRes.contents[0].mimeType, 'text/html;profile=mcp-app');
    const html = readRes.contents[0].text;
    assert.ok(html.length > 5000 && html.length < 10 * 1024 * 1024);
    assert.ok(!html.includes('<!--APP_SCRIPT-->'), 'Bundled script must be injected');
    assert.ok(html.includes('Token 活动'));
    assert.ok(html.includes('cache-hit-badge'));
    assert.ok(html.includes('data-tab="weekly"'));
    assert.ok(html.includes('data-tab="cumulative"'));

    const callRes = await client.callTool({ name: 'open_token_usage', arguments: {} });
    assert.ok(!callRes.isError);
    assert.ok(callRes.structuredContent);
    const payloadSize = Buffer.byteLength(JSON.stringify(callRes.structuredContent), 'utf8');
    assert.ok(payloadSize < 1024 * 1024, `Payload must be < 1 MiB, got ${payloadSize}`);
    assert.ok(callRes.structuredContent.totalTokens >= 0);
    assert.ok('cacheHitRate' in callRes.structuredContent);
    assert.ok(Array.isArray(callRes.structuredContent.daily));
    assert.ok(Array.isArray(callRes.structuredContent.models));
  } finally {
    await client.close();
  }
});
