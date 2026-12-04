import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distHtml = path.join(__dirname, 'dist', 'app.html');
const serverPath = path.join(__dirname, 'src', 'server.mjs').replace(/\\/g, '/');

if (!fs.existsSync(distHtml)) {
  console.log('dist/app.html not found, running build...');
  execFileSync(process.execPath, [path.join(__dirname, 'build.mjs')], {
    cwd: __dirname,
    stdio: 'inherit',
  });
}

const configHome = process.env.AGY_CONFIG_DIR || path.join(os.homedir(), '.gemini', 'config');
const targetPluginDir = path.join(configHome, 'plugins', 'agy-token-shower');
const targetAssetsDir = path.join(targetPluginDir, 'assets');

fs.mkdirSync(targetAssetsDir, { recursive: true });
fs.copyFileSync(path.join(__dirname, 'plugin', 'plugin.json'), path.join(targetPluginDir, 'plugin.json'));
fs.copyFileSync(
  path.join(__dirname, 'plugin', 'assets', 'logo.svg'),
  path.join(targetAssetsDir, 'logo.svg'),
);

const mcpConfig = {
  mcpServers: {
    'token-shower': {
      command: 'node',
      args: [serverPath],
    },
  },
};

fs.writeFileSync(
  path.join(targetPluginDir, 'mcp_config.json'),
  `${JSON.stringify(mcpConfig, null, 2)}\n`,
  'utf8',
);

console.log(`Installed agy-token-shower plugin to: ${targetPluginDir}`);
console.log(`Server entry: ${serverPath}`);
console.log('Open Antigravity -> right side pane "+" menu -> "Token 消耗" (or restart MCP servers in Settings).');
