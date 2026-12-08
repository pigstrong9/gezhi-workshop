import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'node_modules', '@heroui', 'styles');
const source = join(pkg, 'dist', 'heroui.min.css');
const targetDir = join(root, 'vendor', 'heroui');

if (!existsSync(source)) {
  console.error('未找到 @heroui/styles。请先执行 npm install，再运行 npm run vendor:heroui。');
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, join(targetDir, 'heroui.min.css'));

const license = join(pkg, 'LICENSE');
if (existsSync(license)) copyFileSync(license, join(targetDir, 'LICENSE'));

const version = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version;
writeFileSync(join(targetDir, 'VERSION.txt'),
  `@heroui/styles ${version}\n` +
  'Source: https://www.npmjs.com/package/@heroui/styles\n' +
  'File: dist/heroui.min.css (prebuilt, Apache-2.0)\n' +
  'Bundled: Tailwind CSS v4.3.5 utilities/preflight (MIT; banner retained in the CSS file)\n' +
  'Vendored for offline file:// use; no runtime network requests.\n');

console.log(`已更新 vendor/heroui/heroui.min.css（@heroui/styles ${version} 预编译样式）`);
