# S57 (1/12 kväll): fliken Ljus - karta, tabell, kurva, moln ur MEPS, fel i konsolen? Skärmbilder i matprov-sida.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S57'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("response", lambda r: fel.append(f"SVAR {r.status}: " + r.url[:200]) if r.status >= 400 else None)
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('ljus')"); await pg.wait_for_timeout(4000)
        async def info(namn):
            r = await pg.evaluate("""() => ({ klass: document.body.className, vy: !$('vyLjus').hidden, status: $('ljStatus').textContent, kartTid: $('kartTidLjus').textContent,
              bild: $('kLjus').querySelectorAll('image').length, linjer: $('kLjus').querySelectorAll('path').length, et: $('kLjus').querySelectorAll('.ljEt').length,
              tabell: $('ljTabell').innerText.slice(0, 1400), horisont: $('ljHorisont').querySelectorAll('polygon').length, kurva: $('ljKurva').querySelectorAll('polyline').length })""")
            print(namn, json.dumps(r, ensure_ascii=False)); await pg.screenshot(path=f"matprov/s57_{namn}.png", full_page=True)
        await pg.evaluate("ljSattTid(Date.parse('2026-12-01T16:00:00Z'))"); await pg.wait_for_timeout(2500); await info("skymning")
        await pg.evaluate("ljSattTid(Date.parse('2026-12-01T23:00:00Z'))"); await pg.wait_for_timeout(2500); await info("natt")
        await pg.evaluate("$('ljMoln').click()"); await pg.wait_for_timeout(15000); await info("natt_moln")
        await pg.evaluate("LJ.punkt = {lat: 68.36, lon: 18.78}; ljSattTid(Date.parse('2026-12-01T10:30:00Z'))"); await pg.wait_for_timeout(8000); await info("abisko_dag")
        await pg.evaluate("LJ.punkt = {lat: 67.85, lon: 20.2}; ljPunkt()"); await pg.wait_for_timeout(8000); await info("kiruna")
        await pg.evaluate("$('ljHojd').value = '500'; $('ljHojd').dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(3000); await info("kiruna_500m")
        await pg.evaluate("$('ljBM').click()"); await pg.wait_for_timeout(12000)
        print("blackmarble:", await pg.evaluate("[$('kLjusBM').querySelectorAll('image').length, $('ljBMInfo').textContent]")); await pg.screenshot(path="matprov/s57_blackmarble.png")
        await pg.evaluate("satVb(300, 600, 250)"); await pg.wait_for_timeout(6000); await pg.screenshot(path="matprov/s57_blackmarble_zoom.png")
        await pg.evaluate("$('ljBM').click()")
        box = await pg.evaluate("(() => { const r = $('karta').getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; })()")
        await pg.mouse.move(box[0], box[1]); await pg.wait_for_timeout(800)
        print("hovring:", await pg.evaluate("$('kTips').hidden ? '(dold)' : $('kTips').innerText"))
        await pg.evaluate("$('ljMoln').click()")
        print("--- fel ---"); [print(f) for f in fel[:40]]
        await b.close()
asyncio.run(main())
