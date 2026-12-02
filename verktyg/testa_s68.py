# S68 (2/12): Experiment Lågväder.
import asyncio, time, os, json
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S68'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100}); fel = []
        pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(5000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('exp')"); await pg.wait_for_timeout(1500)
        await pg.evaluate("$('expValLag').click()"); await pg.wait_for_timeout(8000)
        print("status:", await pg.evaluate("$('lagStatus').textContent"), await pg.evaluate("$('lagPerioder').innerText"), await pg.evaluate("$('kLag').childNodes.length"))
        await pg.screenshot(path="matprov/s68_1.png")
        await pg.evaluate("const b = $('lagPerioder').querySelectorAll('button'); b[Math.min(2, b.length - 1)].click()"); await pg.wait_for_timeout(4000)
        print("p3:", await pg.evaluate("$('lagStatus').textContent"), await pg.evaluate("$('kLag').childNodes.length"))
        await pg.screenshot(path="matprov/s68_2.png")
        await pg.evaluate("$('expValGraupel').click()"); await pg.wait_for_timeout(1500); print("graupel -> kLag:", await pg.evaluate("$('kLag').childNodes.length"))
        print("--- fel ---"); [print(f) for f in fel[:20]]
        await b.close()
asyncio.run(main())
