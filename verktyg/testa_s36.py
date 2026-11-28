# Prov S36 (28/11): Ledskikt paket A-C - Skew-T, vind/Ri, frekvens per ledskikt, lodrat linje, avdunstningsskikt, karta
import asyncio, time, os
from playwright.async_api import async_playwright
SIDA = "https://metvyer.github.io/modelltittaren/?prov=" + str(int(time.time()))
os.makedirs('matprov', exist_ok=True); open('sida.md', 'w').write('S36')
async def vanta(s, villkor, sek=120):
    for i in range(sek):
        await s.wait_for_timeout(1000)
        if await s.evaluate(villkor): return True
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1400}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto(SIDA); await s.wait_for_timeout(4000)
        await s.evaluate("$('testskylt').hidden = true; LED.lat = 59.78; LED.lon = 21.37; bytLage('led')"); await s.wait_for_timeout(300)
        await s.evaluate("$('testskylt').hidden = true")
        ok = await vanta(s, "$('ledStatus').textContent.startsWith('Klart') || $('ledStatus').textContent.startsWith('Kunde')")
        print("status:", await s.evaluate("$('ledStatus').textContent + ' | ' + $('ledPlats').textContent + ' | ' + $('ledKorn').textContent"))
        print("knappar:", await s.evaluate("['ledFarg','ledSkew','ledRiK','ledAvdK','ledKarta'].map(i => i + ':' + !!$(i)).join(' ')"))
        print("yta:", await s.evaluate("(() => { const pr = LED.data.prof[LED.t]; return JSON.stringify({ hav: pr.hav, sst: pr.sst && +(pr.sst - 273.15).toFixed(2), ws: pr.ws && +pr.ws.toFixed(1), avd: pr.avd && { h: +pr.avd.h.toFixed(1), dM: +pr.avd.dM.toFixed(1), f: Math.round(pr.avd.f / 1e6), L: Math.round(pr.avd.L) } }); })()"))
        print("avd alla timmar:", await s.evaluate("LED.data.prof.map((pr, t) => pr && pr.avd ? t + ':' + pr.avd.h.toFixed(1) : t + ':-').filter((x, i) => i % 3 === 0).join(' ')"))
        await vanta(s, "LED.data && LED.data.kW !== undefined", 60)
        print("vind:", await s.evaluate("(() => { const D = LED.data, pr = D.prof[LED.t]; const P = ledSkikt(pr, true); return 'kW ' + D.kW + ', punkter med vind ' + pr.pt.filter(a => isFinite(a.u)).length + ' av ' + pr.pt.length + ', Ri-skikt ' + P.sk.filter(x => x.r).length + ', rMark ' + (pr.rMark ? pr.rMark.ri.toFixed(2) + ' @' + Math.round(pr.rMark.z) : '-') + ' | ' + $('ledVindStatus').textContent; })()"))
        print("ledskikt:", await s.evaluate("(() => { const u = []; LED.data.prof.forEach((pr, t) => { if (!pr) return; const L = ledLedskikt(ledSkikt(pr, true)); if (L.length) u.push(t + ':' + L.map(d => d.typ[0] + Math.round(d.bas) + '-' + Math.round(d.topp) + '/' + d.dM.toFixed(1) + '/' + Math.round(d.f / 1e6) + 'MHz').join(',')); }); return u.slice(0, 20).join(' ') || 'inga'; })()"))
        print("lista:", await s.evaluate("$('ledLista').innerText.slice(0, 700).replace(/\\n/g, ' | ')"))
        print("diagram:", await s.evaluate("'grad text ' + [...$('ledGradSvg').querySelectorAll('text')].filter(t => /≳|Avdunst/.test(t.textContent)).length + ', lodrata lila ' + [...$('ledGradSvg').querySelectorAll('line[stroke=\"#7c3aed\"]')].length + ', turkos i TH ' + $('ledTH').querySelectorAll('line[stroke=\"#0d9488\"]').length"))
        await s.screenshot(path="matprov/s36a.png", full_page=True)
        await s.evaluate("$('ledSkew').click(); $('ledRiK').click()"); await s.wait_for_timeout(1500)
        print("skew+ri:", await s.evaluate("LED.skew + ' ' + LED.ri + ' | prof paths ' + $('ledProfSvg').querySelectorAll('path').length + ', lila band ' + [...$('ledProfSvg').querySelectorAll('rect[fill=\"#7c3aed\"]')].length + ', Ri-rutor ' + [...$('ledTH').querySelectorAll('rect')].filter(r => /ledRi/.test(r.getAttribute('fill') || '')).length"))
        await s.evaluate("(() => { const t = LED.data.prof.findIndex(pr => pr && ledLedskikt(ledSkikt(pr, true)).some(d => d.typ === 'Upplyft')); if (t >= 0) { LED.t = t; ledRita(); } })()"); await s.wait_for_timeout(1500)
        print("timme med upplyft:", await s.evaluate("LED.t + ' | lodrata lila ' + [...$('ledGradSvg').querySelectorAll('line[stroke=\"#7c3aed\"]')].length + ', lila band ' + [...$('ledProfSvg').querySelectorAll('rect[fill=\"#7c3aed\"]')].length + ' | ' + $('ledLista').innerText.slice(0, 500).replace(/\\n/g, ' | ')"))
        await s.evaluate("$('ledProfSvg').scrollIntoView({block: 'center'})"); await s.wait_for_timeout(300)
        await s.screenshot(path="matprov/s36b.png", full_page=True)
        # zooma hogre -> mer vind hamtas
        await s.evaluate("LED.z0 = 0; LED.z1 = 4500; ledRita()"); await vanta(s, "LED.data.kW < 40", 40)
        print("vind efter zoom 4500 m:", await s.evaluate("'kW ' + LED.data.kW + ' | ' + $('ledVindStatus').textContent"))
        await s.evaluate("ledNollstall()"); await s.wait_for_timeout(500)
        # kartan
        print("karta index:", await s.evaluate("(async () => { const i = await ledKIndex(); return i ? i.dtg + ' tider ' + i.tider.length + ' ' + i.ny + 'x' + i.nx : 'inget index'; })()"))
        await s.wait_for_timeout(3000)
        print("karta:", await s.evaluate("$('kLedK').querySelectorAll('image').length + ' bild | ' + $('ledKInfo').textContent + ' | ' + $('ledKForkl').innerText.replace(/\\n/g, ' ')"))
        print("karta statistik:", await s.evaluate("(() => { const c = LEDK.cur; if (!c) return '-'; const n = c.i.ny * c.i.nx, u = c.u; let hav = 0, l = 0, a = 0, typ = [0, 0, 0, 0], fl = []; for (let q = 0; q < n; q++) { if (u[n + q] & 8) continue; hav++; if (u[q]) { l++; typ[u[n + q] & 7]++; fl.push(ledFdek(u[q], c.i)); } if (u[3 * n + q]) a++; } fl.sort((x, y) => x - y); return 'hav ' + hav + ', ledskikt ' + l + ' (yt/ytb/upp ' + typ.slice(1).join('/') + '), median f ' + (fl.length ? Math.round(fl[fl.length >> 1] / 1e6) + ' MHz' : '-') + ', avdunstning ' + a; })()"))
        for k in ["avd", "fang"]:
            await s.evaluate(f"$('ledKarta').value = '{k}'; $('ledKarta').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(1500)
            await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.screenshot(path=f"matprov/s36k_{k}.png")
        await s.evaluate("$('ledKarta').value = 'fmin'; $('ledKarta').dispatchEvent(new Event('change'))"); await s.wait_for_timeout(1500)
        await s.evaluate("$('karta').scrollIntoView({block: 'start'})"); await s.screenshot(path="matprov/s36k_fmin.png")
        # hovring pa kartan over Gotlandshavet
        hv = await s.evaluate("(() => { const r = ruta(57.5, 19.0), svg = $('karta'), b = svg.getBoundingClientRect(); return [b.left + (r.ix - vb.x) / vb.w * b.width, b.top + (KY - 1 - r.iy - vb.y) / vb.h * b.height]; })()")
        await s.mouse.move(hv[0], hv[1]); await s.wait_for_timeout(400)
        print("kartans hovring:", await s.evaluate("$('kTips').hidden + ' | ' + $('kTips').innerText.replace(/\\n/g, ' | ')"))
        # landpunkt (Uppsala) -> fragar
        await s.evaluate("ledKartKlick(59.86, 17.64)"); await s.wait_for_timeout(800)
        print("land:", await s.evaluate("$('ledStatus').textContent + ' | ' + $('ledLista').innerText.replace(/\\n/g, ' ')"))
        print("fel:", fel[:5]); await b.close()
asyncio.run(main())
