# S61 (2/12): kluster i ensemble-panelen - kort, karta, skärmbilder.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S61'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(2000)
        await pg.evaluate("const m = $('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(5000)
        await pg.evaluate("$('brisKlPa').click()"); await pg.wait_for_timeout(6000)
        async def info(namn):
            r = await pg.evaluate("""() => ({ set: KLU.set, f: KLU.f, kort: [...document.querySelectorAll('.klKort')].map(k => k.innerText.replace(/\\n/g, ' | ')), info: $('brisKlInfo').textContent,
              kartTid: $('kartTidBris').textContent, status: $('brisStatus').textContent, vagar: $('kBris').querySelectorAll('path').length, bild: $('kBris').querySelectorAll('image').length })""")
            print(namn, json.dumps(r, ensure_ascii=False)); await pg.screenshot(path=f"matprov/s61_{namn}.png")
        await info("alla_f2")
        await pg.evaluate("document.querySelectorAll('.klKort')[1] && document.querySelectorAll('.klKort')[1].click()"); await pg.wait_for_timeout(3000); await info("alla_f2_B")
        await pg.evaluate("const s = $('brisKlSet'); s.value = 'aifs'; s.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(3000)
        await pg.evaluate("const f = $('brisKlF'); f.value = '3'; f.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(3000); await info("aifs_f3")
        await pg.evaluate("$('brisKlPa').click()")
        print("--- fel ---"); [print(f) for f in fel[:30]]
        await b.close()
asyncio.run(main())
