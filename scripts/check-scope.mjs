#!/usr/bin/env node
/**
 * 公开版范围硬约束（dsh-siwei-public）：
 * 只保留公共写作（思维工艺每日 DEMO）线与看板；科研线、备课线及其工具/技能组不得进入。
 * 用法：node scripts/check-scope.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCAN_DIRS = ['lib', 'gallery', 'locale'];
const SCAN_FILES = ['package.json', 'cordis.patch.yml'];
const BANNED = [
  ['research-line', /科研|dsh-research|research-pipeline|soc-sci-paper|A1_文献|B4\b/],
  ['lesson-line', /备课|lesson-pipeline|lesson_|lesson-/i],
  ['other-skill-groups', /skills[\\/]|SKILL\.md/],
  ['multi-line-interface', /\bLINES\b|lineAvailability|data\.lines|\blines\s*:\s*\[/],
];
const findings = [];
function scanFile(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8');
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [name, re] of BANNED) if (re.test(line)) findings.push(`${rel}:${i + 1} [${name}]`);
  });
}
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.isFile()) {
      if (/\.(js|mjs|json|html|css|ya?ml)$/i.test(entry.name)) scanFile(relative(ROOT, p).replace(/\\/g, '/'));
    }
  }
}
for (const d of SCAN_DIRS) {
  if (existsSync(join(ROOT, d)) && statSync(join(ROOT, d)).isDirectory()) walk(join(ROOT, d));
}
for (const f of SCAN_FILES) if (existsSync(join(ROOT, f))) scanFile(f);
if (existsSync(join(ROOT, 'skills'))) findings.push('skills/ [other-skill-groups]');
if (existsSync(join(ROOT, 'SKILL.md'))) findings.push('SKILL.md [other-skill-groups]');
const entry = readFileSync(join(ROOT, 'lib/index.js'), 'utf8');
if (!/name:\s*['"]siwei_status['"]/.test(entry)) findings.push('lib/index.js [missing siwei_status]');
if (!existsSync(join(ROOT, 'gallery/index.html'))) findings.push('gallery/index.html [dashboard missing]');
if (findings.length) {
  console.error('公开版范围检查失败：含公共写作线/看板以外的能力或引用');
  for (const x of findings.slice(0, 80)) console.error('- ' + x);
  process.exit(1);
}
console.log('范围检查通过：只包含公共写作线 + 看板；未发现科研/备课能力或技能组。');
