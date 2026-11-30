# S41 (30/11): fliken Observationer - SMHI + METAR, plottar, farg, station med tidsserie, arkiv
import asyncio, time, os
from playwright.async_api import async_playwright
SIDA = "https://metvyer.github.io/modelltittaren/?prov=" + str(int(time.time()))
os.makedirs('matprov', exist_ok=True); open('sida.md', 'w').write('S41')
async def vanta(s, villkor, sek=90):
    for i in range(sek):
        await s.wait_for_timeout(1000)
        if await s.evaluate(villkor): return True
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1300}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto(SIDA); await s.wait_for_timeout(4000)
        await s.evaluate("$('testskylt').hidden = true; bytLage('obsv')"); await s.wait_for_timeout(300); await s.evaluate("$('testskylt').hidden = true")
        ok = await vanta(s, "OBV.data || /Kunde/.test($('obvStatus').textContent)", 60)
        print("status:", await s.evaluate("$('obvStatus').textContent + ' | ' + $('obvTid').textContent + ' | ' + $('obvArkivInfo').textContent"))
        print("data:", await s.evaluate("OBV.data ? OBV.data.st.length + ' st, ' + OBV.data.metar.length + ' metar, hämtning ' + OBV.data.ms + ' ms, ritade ' + (OBV.ritade||[]).length : '-'"))
        print("exempel SMHI:", await s.evaluate("(() => { const l = obvStationer(OBV.data).filter(x => x.typ === 's'); const u = l.find(x => /Uppsala/.test(x.n)) || l[0]; return obvText(u).replace(/\\n/g, ' | '); })()"))
        print("exempel METAR:", await s.evaluate("(() => { const l = obvStationer(OBV.data).filter(x => x.typ === 'm'); const u = l.find(x => x.id === 'ESCM') || l[0]; return u ? JSON.stringify({id: u.id, T: u.T, ff: u.ff, vis: u.vis, wx: u.wx, bas: u.bas, N: u.N, lag: u.lag}) + ' ' + u.raw : '-'; })()"))
        print("vaderkoder:", await s.evaluate("[...new Set(obvStationer(OBV.data).filter(x => x.typ === 's' && isFinite(x.wxk)).map(x => x.wxk + '=' + (x.wx || '∅')))].sort().join(' ')"))
        await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(300)
        await s.screenshot(path="matprov/s41a_hela.png")
        await s.evaluate("(() => { const f = rutaF(59.55, 17.4); satVb(f.fx - 90, KY - 1 - f.fy - 60, 180); })()"); await s.wait_for_timeout(800)
        print("ritade zoomat:", await s.evaluate("(OBV.ritade||[]).length"))
        await s.screenshot(path="matprov/s41b_plott.png")
        await s.evaluate("$('obvVisa').value = 'bas'; $('obvVisa').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(600)
        await s.screenshot(path="matprov/s41c_bas.png")
        await s.evaluate("$('obvVisa').value = 'plot'; $('obvVisa').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(400)
        # klicka SMHI Uppsala och METAR ESSA
        for vem in ["(x => x.typ === 's' && /Uppsala/.test(x.n))", "(x => x.typ === 'm' && x.id === 'ESSA')"]:
            await s.evaluate(f"(() => {{ const st = obvStationer(OBV.data).find({vem}); if (st) obvVisaStation(st); }})()")
            await vanta(s, "!/Hämtar/.test($('obvSerieInfo').textContent)", 30)
            print("station:", await s.evaluate("$('obvStNamn').textContent + ' | ' + $('obvSerieInfo').textContent + ' | paths ' + $('obvSerieSvg').querySelectorAll('path').length + ' | punkter T ' + (OBV.serie ? OBV.serie.P.T.length : 0)"))
        await s.evaluate("$('obvStation').scrollIntoView({block: 'start'})"); await s.wait_for_timeout(300)
        await s.screenshot(path="matprov/s41d_serie.png")
        print("arkivlista:", await s.evaluate("JSON.stringify(OBV.lista)"))
        print("fel:", fel[:5]); await b.close()
asyncio.run(main())
