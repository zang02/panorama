"""Генерирует PNG-иконки PWA из собственной SVG-эмблемы (три корпуса под панорамной дугой).
Запуск: python3 web/scripts/gen_icons.py  (нужен Playwright и Chrome; результат лежит в web/public/icons и коммитится)."""
import pathlib
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'icons'

def emblem(scale: float, rounded: bool) -> str:
    """scale — доля холста, занятая эмблемой (для maskable ≤ 0.6: безопасная зона 80% по диаметру круга)."""
    r = 112 if rounded else 0
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24305a"/><stop offset="1" stop-color="#0a0f1e"/></linearGradient>
<linearGradient id="arc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs>
<rect width="512" height="512" rx="{r}" fill="url(#bg)"/>
<g transform="translate(256 262) scale({scale}) translate(-256 -256)">
<path d="M70 250 A190 190 0 0 1 442 250" fill="none" stroke="url(#arc)" stroke-width="22" stroke-linecap="round"/>
<path d="M104 410V272l74-46v184zM198 410V176l86-58v292zM304 410V230l104 56v124z" fill="#818cf8"/>
<path d="M198 410V176l86-58v292z" fill="#a5b4fc"/>
<path d="M228 200h26v30h-26zm0 56h26v30h-26zm0 56h26v30h-26zM128 300h22v28h-22zm0 52h22v28h-22zM338 310h24v28h-24zm0 52h24v28h-24z" fill="#0a0f1e" fill-opacity=".72"/>
<path d="M70 410h372" stroke="#475569" stroke-width="14" stroke-linecap="round"/>
</g></svg>'''

JOBS = [  # файл, размер, доля эмблемы, скругление
    ('icon-192.png', 192, 0.86, True), ('icon-512.png', 512, 0.86, True),
    ('maskable-512.png', 512, 0.56, False), ('maskable-192.png', 192, 0.56, False),
    ('apple-touch-icon.png', 180, 0.86, False),
]

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'emblem.svg').write_text(emblem(0.9, True), encoding='utf-8')
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for name, size, scale, rounded in JOBS:
            pg = b.new_page(viewport={'width': size, 'height': size})
            svg = emblem(scale, rounded).replace('width="512" height="512"', f'width="{size}" height="{size}"')
            pg.set_content(f'<body style="margin:0;background:transparent">{svg}</body>')
            pg.screenshot(path=str(OUT / name), omit_background=True)
            pg.close()
        b.close()

if __name__ == '__main__':
    main()
