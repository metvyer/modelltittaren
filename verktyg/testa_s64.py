# S64 (2/12): vindkartor, meteogram och vindros (kluster + utan), Uppsala.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S64'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(2000)
        await pg.evaluate("const m = $('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(4000)
        await pg.evaluate("const e = $('brisEns'); e.value = 'ifs'; e.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(5000)
        if await pg.evaluate("KLU.pa"): await pg.evaluate("$('brisKlPa').click()")
        await pg.wait_for_timeout(2000)
        await pg.evaluate("const s = $('brisTid'); s.value = '12'; s.dispatchEvent(new Event('change'))")
        for f in ["vp", "bm"]:
            await pg.evaluate(f"const s = $('brisFarg'); s.value = '{f}'; s.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(4000)
            r = await pg.evaluate("() => ({ kor: $('brisKor').value, hamt: $('brisHamtInfo').textContent, kartTid: $('kartTidBris').textContent, status: $('brisStatus').textContent, bild: $('kBris').querySelectorAll('image').length, skala: $('brisSkala').textContent.slice(0, 160), gr: [...$('brisGr').options].map(o => o.text) })")
            print(f, json.dumps(r, ensure_ascii=False)); await pg.screenshot(path=f"matprov/s64_{f}.png")
        await pg.evaluate("$('brisMetKnapp').click()"); await pg.wait_for_timeout(9000)
        r = await pg.evaluate("() => ({ rub: $('brisMetRub').textContent, svg: document.querySelectorAll('#brisMetRut .metSvg path').length, ros: document.querySelectorAll('.rosSvg').length, text: $('brisMetRut').innerText.slice(0, 300) })")
        print("met ifs:", json.dumps(r, ensure_ascii=False)); await pg.screenshot(path="matprov/s64_met_ifs.png")
        await pg.evaluate("metStang(); $('brisKlPa').click()"); await pg.wait_for_timeout(5000)
        await pg.evaluate("const k = document.querySelector('.klKort[data-s=alla]'); k && k.click()"); await pg.wait_for_timeout(3000)
        await pg.evaluate("$('brisMetKnapp').click()"); await pg.wait_for_timeout(12000)
        r = await pg.evaluate("() => ({ rub: $('brisMetRub').textContent, svg: document.querySelectorAll('#brisMetRut .metSvg path').length, ros: document.querySelectorAll('.rosSvg').length, text: $('brisMetRut').innerText.slice(0, 300) })")
        print("met kluster:", json.dumps(r, ensure_ascii=False)); await pg.screenshot(path="matprov/s64_met_kluster.png")
        print("--- fel ---"); [print(f) for f in fel[:30]]
        await b.close()
asyncio.run(main())
