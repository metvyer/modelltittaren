# S63 (2/12): 500 hPa-kluster, lågtryck (centra + spår), frimärken 500 hPa.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S63'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(2000)
        await pg.evaluate("const m = $('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(5000)
        if await pg.evaluate("!KLU.pa"): await pg.evaluate("$('brisKlPa').click()")
        await pg.wait_for_timeout(5000)
        async def info(namn, vant=4000):
            await pg.wait_for_timeout(vant)
            r = await pg.evaluate("""() => ({ set: KLU.set, var: KLU.var, rader: [...document.querySelectorAll('.klRad')].map(k => k.innerText.replace(/\\n/g, ' | ')), kartTid: $('kartTidBris').textContent, status: $('brisStatus').textContent,
              lt: $('brisLtInfo').textContent.slice(0, 400), ltElem: $('kBrisL').childNodes.length, kl: $('brisKlInfo').textContent.slice(0, 200), vagar: $('kBris').querySelectorAll('path').length })""")
            print(namn, json.dumps(r, ensure_ascii=False, indent=1)); await pg.screenshot(path=f"matprov/s63_{namn}.png")
        await pg.evaluate("const s = $('brisLt'); s.value = 'centra'; s.dispatchEvent(new Event('change'))"); await info("centra_p", 8000)
        await pg.evaluate("const s = $('brisLt'); s.value = 'spar'; s.dispatchEvent(new Event('change'))"); await info("spar_p", 15000)
        await pg.evaluate("const s = $('brisLtGr'); s.value = '990'; s.dispatchEvent(new Event('change'))"); await info("spar_990", 8000)
        await pg.evaluate("const s = $('brisLt'); s.value = 'av'; s.dispatchEvent(new Event('change'))")
        await pg.evaluate("const s = $('brisKlVar'); s.value = 'z'; s.dispatchEvent(new Event('change'))"); await info("z500", 6000)
        await pg.evaluate("$('brisFrimKnapp').click()"); await pg.wait_for_timeout(8000)
        r = await pg.evaluate("() => ({ rub: $('brisFrimRub').textContent, antal: document.querySelectorAll('.frim').length, fel: [...document.querySelectorAll('.frimFel')].map(e => e.textContent) })")
        print("frimärken z:", json.dumps(r, ensure_ascii=False)); await pg.screenshot(path="matprov/s63_frim_z.png")
        await pg.evaluate("friStang(); const s = $('brisKlVar'); s.value = 'p'; s.dispatchEvent(new Event('change'))")
        print("--- fel ---"); [print(f) for f in fel[:30]]
        await b.close()
asyncio.run(main())
