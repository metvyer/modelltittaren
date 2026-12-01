# S54 (1/12 kväll): met.no-radarn på sidan - laddas ramarna? Fel i konsolen/nätet?
import asyncio, time, json
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S54')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1000})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("requestfailed", lambda r: fel.append("NÄT: " + r.url[:200] + " " + str(r.failure)))
        pg.on("response", lambda r: fel.append(f"SVAR {r.status}: " + r.url[:200]) if r.status >= 400 else None)
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type in ("error", "warning") else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        for namn, js, v in [("smhi", "OBS.rad='smhi'; bytLage('rad')", 20000), ("metno", "OBS.rad='metno'; obsFyllVal(); OBS.ramar=[]; obsLadda(true)", 30000)]:
            await pg.evaluate(js); await pg.wait_for_timeout(v)
            r = await pg.evaluate("""() => ({ status: (document.getElementById('obsStatus')||{}).textContent, tid: (document.getElementById('obsTid')||{}).textContent,
              ramar: OBS.ramar.length, medBild: OBS.ramar.filter(r => r.bild).length, rad: OBS.rad, lage: OBS.lage, filer: obsMetCat.filer.length, sista: obsMetCat.filer.slice(-1)[0] || '',
              exUrl: OBS.ramar.length ? JSON.stringify(OBS.ramar[0].url({W:1000,H:800,...(typeof obsVy==='function'?obsVy():{})})).slice(0,600) : '' })""")
            print(namn, json.dumps(r, ensure_ascii=False))
            await pg.screenshot(path=f"s54_{namn}.png")
        print("--- fel/varningar ---")
        for f in fel[:60]: print(f)
        await b.close()
asyncio.run(main())
