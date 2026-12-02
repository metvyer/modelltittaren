# S60 (2/12): Ensemble-panelen med AIFS ENS och IFS ENS (dynamical.org) - tryck och nederbörd, skärmbilder.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S60'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1000})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(2000)
        await pg.evaluate("const m = $('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(4000)
        async def info(namn):
            r = await pg.evaluate("""() => ({ ens: BRI.ens, kor: [...$('brisKor').options].map(o => o.text), dtg: BRI.dtg, hamt: $('brisHamtInfo').textContent, status: $('brisStatus').textContent,
              kartTid: $('kartTidBris').textContent, vagar: $('kBris').querySelectorAll('path').length, bild: $('kBris').querySelectorAll('image').length, hl: $('kBris').querySelectorAll('.brisHL').length, kalla: $('brisKalla').textContent })""")
            print(namn, json.dumps(r, ensure_ascii=False)); await pg.screenshot(path=f"matprov/s60_{namn}.png")
        for ens in ["aifs", "ifs"]:
            await pg.evaluate(f"const e = $('brisEns'); e.value = '{ens}'; e.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(7000); await info(ens + "_tryck")
            await pg.evaluate("brisStega(16)"); await pg.wait_for_timeout(3000)
            await pg.evaluate("const f = $('brisFarg'); f.value = 'nbp'; f.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(4000); await info(ens + "_nb")
            await pg.evaluate("const f = $('brisFarg'); f.value = 'sprid'; f.dispatchEvent(new Event('change'))")
        await pg.evaluate("const e = $('brisEns'); e.value = 'bris'; e.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(6000); await info("bris")
        print("--- fel ---"); [print(f) for f in fel[:30]]
        await b.close()
asyncio.run(main())
