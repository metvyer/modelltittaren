# S43 (30/11): sidan laddar utan JS-fel efter borttagna gröna ytor/knappar; svAuto i Sannolikhet och Favoriter
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S43')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1000}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e))); s.on("console", lambda m: fel.append("console: " + m.text) if m.type == "error" else None)
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(6000)
        print("knappar kvar:", await s.evaluate("[!!document.getElementById('visaSnabb'), !!document.getElementById('visaHamtOmr')]"))
        for lg in ["f", "p"]:
            await s.evaluate(f"bytLage('{lg}')"); await s.wait_for_timeout(12000)
            print(lg, "status:", await s.evaluate("$('pStatus').textContent"), "| rutor:", await s.evaluate("document.querySelectorAll('#kOmr rect').length"), "| kProb:", await s.evaluate("document.querySelectorAll('#kProb image').length"))
        await s.screenshot(path="matprov/s43.png")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
