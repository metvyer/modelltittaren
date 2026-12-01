# S49 (1/12): geodata och sök - lagren ritas, namn vid hovring, sökning efter Gävle zoomar dit. Inget från met.no.
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S49')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1000}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e))); s.on("response", lambda r: fel.append("404 " + r.url) if r.status == 404 else None); s.on("console", lambda m: fel.append("console: " + m.text) if m.type == "error" else None)
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(5000)
        await s.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        await s.evaluate("bytLage('f')"); await s.wait_for_timeout(6000)
        await s.evaluate("GEO.pa=['orter','vagar','alvar','sjoar','ovrigt']; geoRita()"); await s.wait_for_timeout(5000)
        print("lager:", await s.evaluate("JSON.stringify({vagar:document.querySelectorAll('.geo-vagar path').length, alvar:document.querySelectorAll('.geo-alvar path').length, sjoar:document.querySelectorAll('.geo-sjoar path').length, namn:document.querySelectorAll('.geoetik text').length, orter:GEO.orter&&GEO.orter.length})"))
        print("namn i bild:", await s.evaluate("[...document.querySelectorAll('.geoetik text')].slice(0,15).map(t=>t.textContent).join(', ')"))
        await s.screenshot(path="matprov/s49_hela.png")
        await s.fill("#geoSok", "gavle"); await s.wait_for_timeout(6000)
        print("träffar 'gavle':", await s.evaluate("[...document.querySelectorAll('#geoTraff li')].map(l=>l.textContent).slice(0,6).join(' | ')"))
        await s.press("#geoSok", "Enter"); await s.wait_for_timeout(2500)
        print("efter Enter:", await s.evaluate("$('kartPos').textContent"), "| vb.w", await s.evaluate("Math.round(vb.w)"), "| namn i bild:", await s.evaluate("[...document.querySelectorAll('.geoetik text')].slice(0,12).map(t=>t.textContent).join(', ')"))
        await s.screenshot(path="matprov/s49_gavle.png")
        await s.fill("#geoSok", "siljan"); await s.wait_for_timeout(1500)
        print("träffar 'siljan':", await s.evaluate("[...document.querySelectorAll('#geoTraff li')].map(l=>l.textContent).slice(0,4).join(' | ')"))
        await s.press("#geoSok", "Escape"); await s.evaluate("document.activeElement.blur(); document.querySelectorAll('.testskylt').forEach(d => { d.hidden = true; d.style.display = 'none'; })"); await s.wait_for_timeout(400)
        # hovring på en väg
        h = await s.evaluate("(() => { const k = $('karta').getBoundingClientRect(); const p = [...document.querySelectorAll('.geo-vagar path')].find(p => { const r = p.getBoundingClientRect(); const L = p.getTotalLength(), q = p.getPointAtLength(L/2), m = p.getScreenCTM(); const x = q.x*m.a+q.y*m.c+m.e, y = q.x*m.b+q.y*m.d+m.f; return x > k.left+20 && x < k.right-20 && y > k.top+20 && y < k.bottom-20; }); const L = p.getTotalLength(), q = p.getPointAtLength(L/2), m = p.getScreenCTM(); return [q.x*m.a+q.y*m.c+m.e, q.x*m.b+q.y*m.d+m.f]; })()")
        await s.mouse.move(h[0], h[1]); await s.wait_for_timeout(500)
        print("hovring väg:", await s.evaluate("$('kTips').hidden ? '(dold)' : $('kTips').textContent.replace(/\\n/g,' / ')"))
        print("hovring under pekaren:", await s.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + ' id=' + e.id + ' class=' + e.className + ' | ' + (e.textContent || '').slice(0, 80) : '-'; }", h))
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
