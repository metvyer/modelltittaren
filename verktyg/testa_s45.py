# S45 (1/12): byvindsskala "Flyg" i Favoriter (vardelage) - inga JS-fel, forklaringen visar 25/32/40-granserna
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S45')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1000}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e))); s.on("console", lambda m: fel.append("console: " + m.text) if m.type == "error" else None)
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(6000)
        print("skript:", await s.evaluate("[...document.scripts].map(x=>x.src).filter(x=>x.includes('sannolikhet'))"))
        await s.evaluate("bytLage('f')"); await s.wait_for_timeout(12000)
        await s.evaluate("favVal('by', 27)"); await s.wait_for_timeout(4000)
        for vs in ["max", "m0", "medel"]:
            await s.evaluate(f"$('pVisa').value='{vs}'; $('pVisa').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(5000)
            print(vs, "| VKLASS.by:", await s.evaluate("VKLASS.by"), "| förklaring:", await s.evaluate("$('pForkl').textContent"))
            await s.screenshot(path=f"matprov/s45_{vs}.png")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
