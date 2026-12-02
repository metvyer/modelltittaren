# S65 (2/12): fliken Spara väderfall - bildspelet för isbildningsfallet.
import asyncio, time, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S65'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1500, "height": 1100}); fel = []
        pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('fall')"); await pg.wait_for_timeout(3000)
        print("lista:", await pg.evaluate("$('fallLista').innerText"))
        await pg.evaluate("document.querySelector('.fallKort').click()"); await pg.wait_for_timeout(5000)
        for i in [0, 1, 3, 4]:
            await pg.evaluate(f"FALL.i = {i}; fallRita()"); await pg.wait_for_timeout(3500)
            print(i, await pg.evaluate("document.querySelector('.fallText').innerText.slice(0, 200)"))
            await pg.screenshot(path=f"matprov/s65_{i}.png")
        print("antal:", await pg.evaluate("FALL.spel.bilder.length"))
        print("--- fel ---"); [print(f) for f in fel[:20]]
        await b.close()
asyncio.run(main())
