# S51 (1/12): polära satelliter - /tle via mellanservern, passagelistan, banan, GIBS-bilder (passage + dygnsmosaik).
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S51')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1100}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e))); s.on("console", lambda m: fel.append("console: " + m.text) if m.type == "error" else None)
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(5000)
        await s.evaluate("bytLage('sat')"); await s.wait_for_timeout(3000)
        await s.evaluate("document.querySelectorAll('.testskylt').forEach(d => { d.hidden = true; d.style.display = 'none'; })")
        print("satellite.js:", await s.evaluate("typeof satellite"), "| panel:", await s.evaluate("!$('polPanel').hidden"))
        await s.wait_for_timeout(6000)
        print("sat:", await s.evaluate("JSON.stringify(POL.sat.map(x=>x.namn))"), "| passager:", await s.evaluate("POL.lista.length"))
        print("lista:\n ", await s.evaluate("[...document.querySelectorAll('#polLista li')].slice(0,8).map(l=>l.textContent).join('\\n  ')"))
        print("bana:", await s.evaluate("$('kPol') ? $('kPol').children.length : -1"))
        for k in ["pol_tc", "pol_d21"]:
            await s.evaluate(f"$('obsKalla').value='{k}'; $('obsKalla').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(20000)
            print(k, "| ramar:", await s.evaluate("OBS.ramar.length"), "| tid:", await s.evaluate("$('obsTid').textContent"), "| status:", await s.evaluate("$('obsStatus').textContent.slice(0,140)"), "| bild:", await s.evaluate("$('kObs').children.length"))
            await s.screenshot(path=f"matprov/s51_{k}.png")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
