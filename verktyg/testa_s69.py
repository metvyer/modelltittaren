# S69 (2/12): Favoriter -> nederbördstyp-knapparna: hamnar man på fel flik?
import asyncio, time, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S69'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100}); fel = []
        pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(5000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('f')"); await pg.wait_for_timeout(4000)
        st = "() => [lage, fav, $('flikF').getAttribute('aria-selected'), $('flikP').getAttribute('aria-selected'), $('pParam').value, $('underrubrik').textContent.slice(0, 60), ($('pStatus') || $('status') || {}).textContent]"
        print("start", await pg.evaluate(st))
        for v in ["ptRegn", "ptSno"]:
            await pg.evaluate(f"document.querySelector('#favPtyp button[data-v={v}]').click()"); await pg.wait_for_timeout(12000)
            print(v, await pg.evaluate(st), await pg.evaluate("document.querySelector('#favPanel') && getComputedStyle(document.querySelector('#favPanel')).display"))
            await pg.screenshot(path=f"matprov/s69_{v}.png")
        await pg.evaluate("document.querySelector('#favPtyp button[data-m0=ptKod]').click()"); await pg.wait_for_timeout(15000)
        print("typkarta", await pg.evaluate(st), await pg.evaluate("$('pForkl') ? $('pForkl').innerText.slice(0, 200) : ''"))
        await pg.screenshot(path="matprov/s69_typ.png")
        idx = await pg.evaluate("SVIDX && SVIDX.v"); print("SVIDX.v", idx)
        print("--- fel ---"); [print(f) for f in fel[:20]]
        await b.close()
asyncio.run(main())
