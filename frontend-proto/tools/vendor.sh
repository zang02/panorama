#!/usr/bin/env bash
# Пересборка vendor/ и css/tailwind.css из npm — прототип работает без CDN.
# Версии зафиксированы в tools/package.json и package-lock.json. Нужны Node 18+ и доступ к реестру npm.
# vendor/three (three r128 и примеры к нему) — готовый, скрипт его не трогает.
set -euo pipefail
TOOLS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$TOOLS")"
VENDOR="$ROOT/vendor"
NM="$TOOLS/node_modules"

cd "$TOOLS"
npm ci --no-audit --no-fund --loglevel=error

# 1. Шрифт Manrope 400–800: кириллица и латиница (+ext), только woff2
rm -rf "$VENDOR/fonts"
mkdir -p "$VENDOR/fonts/manrope"
node - "$NM/@fontsource/manrope" "$VENDOR/fonts/manrope" <<'JS'
const fs = require('fs'), path = require('path');
const [src, dst] = process.argv.slice(2);
const subsets = ['cyrillic-ext', 'cyrillic', 'latin-ext', 'latin'];
let css = '/* Manrope (SIL OFL 1.1, @fontsource/manrope) — собрано tools/vendor.sh */\n';
for (const w of [400, 500, 600, 700, 800]) {
  const blocks = fs.readFileSync(path.join(src, `${w}.css`), 'utf8').split('/* ').filter(Boolean);
  for (const b of blocks) {
    const name = b.slice(0, b.indexOf(' */'));
    if (!subsets.some(s => name === `manrope-${s}-${w}-normal`)) continue;
    const file = `${name}.woff2`;
    fs.copyFileSync(path.join(src, 'files', file), path.join(dst, file));
    css += '/* ' + b.replace(/src: [^;]+;/, `src: url(./${file}) format('woff2');`).trim() + '\n';
  }
}
fs.writeFileSync(path.join(dst, 'manrope.css'), css);
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(dst, 'LICENSE'));
JS

# 2. Font Awesome Free 6.5.1 (иконки fa-solid / fa-regular)
rm -rf "$VENDOR/fontawesome"
mkdir -p "$VENDOR/fontawesome/css" "$VENDOR/fontawesome/webfonts"
cp "$NM/@fortawesome/fontawesome-free/css/all.min.css" "$VENDOR/fontawesome/css/"
cp "$NM/@fortawesome/fontawesome-free/webfonts/"* "$VENDOR/fontawesome/webfonts/"
cp "$NM/@fortawesome/fontawesome-free/LICENSE.txt" "$VENDOR/fontawesome/"

# 3. Photo Sphere Viewer 5.15.1 (tour.html) и нужный ему three 0.185.1 в виде ES-модулей
rm -rf "$VENDOR/photo-sphere-viewer" "$VENDOR/three-module"
for p in core markers-plugin virtual-tour-plugin; do
  mkdir -p "$VENDOR/photo-sphere-viewer/$p"
  cp "$NM/@photo-sphere-viewer/$p/index.module.js" "$NM/@photo-sphere-viewer/$p/index.css" "$VENDOR/photo-sphere-viewer/$p/"
done
cp "$NM/@photo-sphere-viewer/core/LICENSE" "$VENDOR/photo-sphere-viewer/"
mkdir -p "$VENDOR/three-module"
cp "$NM/three/build/three.module.min.js" "$NM/three/build/three.core.min.js" "$NM/three/LICENSE" "$VENDOR/three-module/"

# 4. Tailwind CSS 3: статический css/tailwind.css вместо cdn.tailwindcss.com
npx tailwindcss -c tailwind.config.js -i tailwind.input.css -o "$ROOT/css/tailwind.css" --minify

echo "vendor/ и css/tailwind.css собраны"
