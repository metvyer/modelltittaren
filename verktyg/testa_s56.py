# S56 (1/12 kväll): Bris i Sannolikhet - laddas index och fält, ritas isobarer/spridning, fel i konsolen? Skärmbilder.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S56'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1000})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("response", lambda r: fel.append(f"SVAR {r.status}: " + r.url[:200]) if r.status >= 400 else None)
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(3000)
        await pg.evaluate("const m = document.getElementById('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(8000)
        async def info(namn):
            r = await pg.evaluate("""() => ({ klass: document.body.className, panel: !$('brisPanel').hidden, info: $('brisInfo').textContent, status: $('brisStatus').textContent,
              kartTid: $('kartTidBris').textContent, vagar: $('kBris').querySelectorAll('path').length, bild: $('kBris').querySelectorAll('image').length, hl: $('kBris').querySelectorAll('.brisHL').length,
              et: $('kBris').querySelectorAll('.brisEt').length, tider: $('brisTid').options.length, val: $('brisTid').value,
              mepsSynlig: getComputedStyle($('pParam').closest('.falt')).display, kProb: getComputedStyle($('kProb')).display })""")
            print(namn, json.dumps(r, ensure_ascii=False)); await pg.screenshot(path=f"matprov/s56_{namn}.png")
        await info("start")
        await pg.evaluate("satVb(0, 0, 1100)"); await pg.wait_for_timeout(1500); await info("utzoomad")
        await pg.evaluate("brisStega(20)"); await pg.wait_for_timeout(4000); await info("plus120")
        await pg.evaluate("$('brisSprid').click()"); await pg.wait_for_timeout(1500); await info("utan_spridning")
        box = await pg.evaluate("(() => { const r = $('karta').getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; })()")
        await pg.mouse.move(box[0], box[1]); await pg.wait_for_timeout(800)
        print("hovring:", await pg.evaluate("$('kTips').hidden ? '(dold)' : $('kTips').innerText"))
        await pg.evaluate("const m = document.getElementById('pModell'); m.value = 'meps'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(3000); await info("tillbaka_meps")
        await pg.evaluate("bytLage('f')"); await pg.wait_for_timeout(3000); await info("favoriter")
        await pg.evaluate("bytLage('brand')"); await pg.wait_for_timeout(4000); print("brand ok:", await pg.evaluate("typeof BR !== 'undefined' && !!BR.falt"))
        print("--- fel ---"); [print(f) for f in fel[:40]]
        await b.close()
asyncio.run(main())
