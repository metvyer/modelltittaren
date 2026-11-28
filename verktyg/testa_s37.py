# Prov S37 (28/11 kvall): strålgång i Ledskikt - punktens profil, linje, PE
import asyncio, time, os
from playwright.async_api import async_playwright
SIDA = "https://metvyer.github.io/modelltittaren/?prov=" + str(int(time.time()))
os.makedirs('matprov', exist_ok=True); open('sida.md', 'w').write('S37')
async def vanta(s, villkor, sek=120):
    for i in range(sek):
        await s.wait_for_timeout(1000)
        if await s.evaluate(villkor): return True
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1500}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto(SIDA); await s.wait_for_timeout(4000)
        await s.evaluate("$('testskylt').hidden = true; LED.lat = 59.78; LED.lon = 21.37; bytLage('led')"); await s.wait_for_timeout(300)
        await s.evaluate("$('testskylt').hidden = true")
        await vanta(s, "$('ledStatus').textContent.startsWith('Klart') || $('ledStatus').textContent.startsWith('Kunde')")
        print("status:", await s.evaluate("$('ledStatus').textContent + ' | knapp ' + !$('strKnapp').hidden"))
        await s.evaluate("$('strKnapp').click()"); await s.wait_for_timeout(1500)
        print("punkt strålar:", await s.evaluate("!$('strRam').hidden + ' paths ' + $('strSvg').querySelectorAll('path').length + ' | ' + $('strStatus').textContent"))
        await s.evaluate("$('strPe').click()"); await vanta(s, "$('strStatus').textContent.startsWith('PE klar')", 60)
        print("punkt PE:", await s.evaluate("$('strStatus').textContent + ' | bild ' + $('strPeSvg').querySelectorAll('image').length + ' | F lågt vid slutet ' + (() => { const E = STR.peRes; return E ? [2, 10, 40].map(r => E.F[(E.nk - 1) * E.nr + r].toFixed(1)).join(', ') : '-'; })()"))
        await s.evaluate("$('strRam').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(400)
        await s.screenshot(path="matprov/s37a.png", full_page=False)
        # linje Utö -> norr om Gotland
        await s.evaluate("$('strValj').click()"); await s.wait_for_timeout(200)
        await s.evaluate("ledKartKlick(59.78, 21.37); ledKartKlick(58.2, 19.3)"); await s.wait_for_timeout(500)
        await vanta(s, "$('strStatus').textContent.startsWith('PE klar') || $('strStatus').textContent.includes('kunde inte')", 120)
        print("linje:", await s.evaluate("STR.lage + ' ' + JSON.stringify(STR.linje) + ' | data ' + (STR.ldata ? STR.ldata.prof.length + ' prof, ' + Math.round(STR.ldata.km) + ' km' : '-') + ' | ' + $('strStatus').textContent + ' | kartlinje ' + $('kStral').childNodes.length"))
        print("linje M vid 20 m och 200 m (start, mitt, slut):", await s.evaluate("(() => { const U = strUnderlag(6000); if (!U) return '-'; const i = [0, U.g.length >> 1, U.g.length - 1]; return i.map(k => Math.round(U.r[k]) + ' km: ' + U.g[k][20].toFixed(1) + '/' + U.g[k][200].toFixed(1) + (U.hav[k] ? ' hav' : ' land')).join(' | '); })()"))
        await s.evaluate("$('strRam').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(400)
        await s.screenshot(path="matprov/s37b.png", full_page=False)
        await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(300)
        await s.screenshot(path="matprov/s37c.png", full_page=False)
        # brytaren av
        await s.evaluate("$('strKnapp').click()"); await s.wait_for_timeout(500)
        print("av:", await s.evaluate("$('strRam').hidden + ' kartlinje ' + $('kStral').childNodes.length"))
        print("fel:", fel[:5]); await b.close()
asyncio.run(main())
