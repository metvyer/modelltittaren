# S66 (2/12): Experiment/graupel - hoppar kartan vid hovring? byte av punkt.
import asyncio, time, os, json
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S66'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for bredd in (1400, 1000):
            pg = await b.new_page(viewport={"width": bredd, "height": 1000}); fel = []
            pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
            await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
            await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
            await pg.evaluate("bytLage('exp')"); await pg.wait_for_timeout(1500)
            await pg.evaluate("const g = $('expValGraupel') || [...document.querySelectorAll('button')].find(x => /Graupel/i.test(x.textContent) && x.closest('#vyExp')); g && g.click()"); await pg.wait_for_timeout(3000)
            pos = "() => { const r = $('karta').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.left), Math.round(r.width), Math.round(r.height), window.scrollY, $('karta').getAttribute('viewBox'), $('kartPos').textContent.slice(0, 40)]; }"
            print(bredd, "start", await pg.evaluate(pos))
            r = await pg.evaluate("() => { const r = $('karta').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
            for fx, fy in [(0.5, 0.5), (0.3, 0.6), (0.6, 0.4)]:
                await pg.mouse.move(r[0] + r[2] * fx, r[1] + r[3] * fy); await pg.wait_for_timeout(400)
                print(bredd, "hovra", fx, fy, await pg.evaluate(pos))
            await pg.mouse.click(r[0] + r[2] * 0.5, r[1] + r[3] * 0.5); await pg.wait_for_timeout(15000)
            print(bredd, "efter klick 1", await pg.evaluate(pos), await pg.evaluate("[EXP.lat, EXP.lon, $('expStatus').textContent]"))
            await pg.screenshot(path=f"matprov/s66_{bredd}_1.png", full_page=True)
            r = await pg.evaluate("() => { const r = $('karta').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }")
            await pg.mouse.move(r[0] + r[2] * 0.3, r[1] + r[3] * 0.3); await pg.wait_for_timeout(400); print(bredd, "hovra 2", await pg.evaluate(pos))
            await pg.mouse.click(r[0] + r[2] * 0.3, r[1] + r[3] * 0.3); await pg.wait_for_timeout(15000)
            print(bredd, "efter klick 2", await pg.evaluate(pos), await pg.evaluate("[EXP.lat, EXP.lon, $('expStatus').textContent]"))
            await pg.screenshot(path=f"matprov/s66_{bredd}_2.png", full_page=True)
            print("fel", fel[:5]); await pg.close()
        await b.close()
asyncio.run(main())
