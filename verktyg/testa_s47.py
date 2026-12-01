# S47 (1/12): Favoriter - Detalj för en timme, sedan längre period. Vad ritas (upplösning per område)?
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S47')
VIS = "P.varden ? JSON.stringify(P.varden.vis.map(r=>[r.o.s,r.o.nx,r.o.ny])) : 'inget'"
async def vanta(s, n=60):
    for i in range(n):
        await s.wait_for_timeout(2000)
        if not await s.evaluate("P.upptagen || P.komboVantar || P.autoVantar"): break
    await s.wait_for_timeout(3000)
    for i in range(n):
        if not await s.evaluate("P.upptagen || P.komboVantar || P.autoVantar"): break
        await s.wait_for_timeout(2000)
async def fall(s, namn, start):
    print("==", namn)
    await s.evaluate(start); await vanta(s)
    await s.evaluate("$('pFran').value='3'; $('pTill').value='3'; $('pTill').dispatchEvent(new Event('change')); $('pFran').dispatchEvent(new Event('change'))"); await vanta(s)
    await s.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close()); $('favDetalj').click()"); await s.wait_for_timeout(400)
    await s.evaluate("(() => { const r = $('karta').getBoundingClientRect(); return favDetaljKlick({ clientX: r.left + r.width * 0.45, clientY: r.top + r.height * 0.6 }); })()"); await vanta(s)
    print(" 1 timme +3:", await s.evaluate("$('pStatus').textContent.slice(0,120)"), "| vis", await s.evaluate(VIS))
    await s.evaluate("$('pTill').value='6'; $('pTill').dispatchEvent(new Event('change'))"); await vanta(s)
    print(" +3..+6   :", await s.evaluate("$('pStatus').textContent.slice(0,160)"), "| vis", await s.evaluate(VIS), "| detalj", await s.evaluate("!!P.detalj"))
    await s.screenshot(path=f"matprov/s47_{namn}.png")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1000}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(5000)
        await s.evaluate("bytLage('f')"); await s.wait_for_timeout(8000)
        await fall(s, "byvind", "favVal('by', 27)")
        await s.evaluate("favDetaljAv()")
        await fall(s, "snodrev", "favVinter('snofok')")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
