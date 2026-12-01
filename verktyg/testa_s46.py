# S46 (1/12): Favoriter -> Snödrev -> Detalj här (klick mitt i kartan) - hamtas 2,5 km?
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S46')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1000}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e))); s.on("console", lambda m: fel.append("console: " + m.text) if m.type == "error" else None)
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(5000)
        await s.evaluate("document.querySelectorAll('dialog[open], .testskylt').forEach(d=>{try{d.close()}catch(e){d.hidden=true}})")
        await s.evaluate("bytLage('f')"); await s.wait_for_timeout(10000)
        idx = "JSON.stringify(P.index.filter(e=>e.dtg===P.dtg).map(e=>[e.v,e.s,e.y0,e.y1,e.x0,e.x1,e.tider.length]))"
        await s.evaluate("favVinter('snofok')")
        for i in range(60):
            await s.wait_for_timeout(3000)
            if not await s.evaluate("P.upptagen || P.komboVantar"): break
        print("efter Snödrev:", await s.evaluate("$('pStatus').textContent"), "| uppl", await s.evaluate("$('pUppl').value"), "| index", await s.evaluate(idx))
        await s.click("#favDetalj"); await s.wait_for_timeout(500)
        bx = await s.locator("#karta").bounding_box(); await s.mouse.click(bx["x"] + bx["width"] * 0.45, bx["y"] + bx["height"] * 0.65)
        t0 = time.time()
        for i in range(80):
            await s.wait_for_timeout(3000)
            st = await s.evaluate("$('pStatus').textContent")
            if i % 5 == 0: print(round(time.time() - t0), "s:", st[:160])
            if i > 2 and not await s.evaluate("P.upptagen || P.komboVantar"): break
        print("efter Detalj:", await s.evaluate("$('pStatus').textContent"), "| detalj", await s.evaluate("JSON.stringify(P.detalj)"), "| uppl", await s.evaluate("$('pUppl').value"), "| storlek", await s.evaluate("$('pStorlek').value"))
        print("index:", await s.evaluate(idx))
        print("vis:", await s.evaluate("P.varden ? JSON.stringify(P.varden.vis.map(r=>[r.o.s,r.o.nx,r.o.ny])) : null"))
        await s.screenshot(path="matprov/s46.png")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
