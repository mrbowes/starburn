import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// The version shown on the title screen: the version in the root package.json, plus the commit it was
// built from (Cloudflare's builds pass it in; locally it comes from git).
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;
// Only a real commit hash counts: some builds pass a branch name here instead.
const sha = v => (/^[0-9a-f]{7,40}$/i.test(v || '') ? v : '');
let commit = sha(process.env.WORKERS_CI_COMMIT_SHA) || sha(process.env.GITHUB_SHA);
if (!commit) { try { commit = sha(execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()); } catch { /* not a git checkout */ } }

// The client imports game rules from ../shared, so Vite must be allowed to read it.
export default defineConfig({
  base: './', // relative asset paths, so the build works from any folder or host
  define: { __VERSION__: JSON.stringify(`v${version}${commit ? ' · ' + commit.slice(0, 7) : ''}`) },
  server: { fs: { allow: ['..'] }, port: 5173 },
  build: { outDir: 'dist', target: 'es2022' },
});
