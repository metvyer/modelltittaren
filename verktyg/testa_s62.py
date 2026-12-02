# S62 (2/12): kortrader för alla set, frimärken, info-rutor, dolda MEPS-delar i ensemble-läget.
import asyncio, time, json, os
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S62'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100})
        fel = []; pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        pg.on("console", lambda m: fel.append("KONSOL: " + m.text[:300]) if m.type == "error" else None)
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(4000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        await pg.evaluate("bytLage('p')"); await pg.wait_for_timeout(2000)
        await pg.evaluate("const m = $('pModell'); m.value = 'bris'; m.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(5000)
        print("dolda:", await pg.evaluate("""() => ['.tidsrad', '#troskRad', '#kartTom', '.tidsforkl'].map(s => { const e = document.querySelector(s); return s + '=' + (e ? getComputedStyle(e).display : 'saknas'); })"""))
        print("om:", await pg.evaluate("$('brisOmRub').textContent + ': ' + $('brisOmText').textContent.slice(0, 120)"))
        if await pg.evaluate("!KLU.pa"): await pg.evaluate("$('brisKlPa').click()")
        await pg.wait_for_timeout(6000)
        async def info(namn):
            r = await pg.evaluate("""() => ({ set: KLU.set, f: KLU.f, t: KLU.t, val: KLU.val, rader: [...document.querySelectorAll('.klRad')].map(k => k.innerText.replace(/\\n/g, ' | ')), kartTid: $('kartTidBris').textContent, frim: !!(KLU.idx && KLU.idx.frimarken), vilka: !!(KLU.idx && Object.values(KLU.idx.set)[0].fonster[0].kluster[0].vilka) })""")
            print(namn, json.dumps(r, ensure_ascii=False, indent=1)); await pg.screenshot(path=f"matprov/s62_{namn}.png", full_page=True)
        await info("start")
        await pg.evaluate("const k = document.querySelector('.klKort[data-s=aifs][data-j=\"1\"]') || document.querySelector('.klKort[data-s=aifs]'); k && k.click()"); await pg.wait_for_timeout(3000); await info("aifs_klick")
        await pg.evaluate("$('brisFrimKnapp').click()"); await pg.wait_for_timeout(8000)
        r = await pg.evaluate("() => ({ rub: $('brisFrimRub').textContent, antal: document.querySelectorAll('.frim').length, fel: [...document.querySelectorAll('.frimFel')].map(e => e.textContent), vagar: document.querySelectorAll('.frim path').length, kust: document.querySelector('.frim use') ? document.querySelector('.frim use').getBBox().width : -1 })")
        print("frimärken aifs:", json.dumps(r, ensure_ascii=False)); await pg.screenshot(path="matprov/s62_frim_aifs.png")
        await pg.evaluate("friStang(); const k = document.querySelector('.klKort[data-s=alla]'); k && k.click()"); await pg.wait_for_timeout(3000)
        await pg.evaluate("$('brisFrimKnapp').click()"); await pg.wait_for_timeout(10000)
        r = await pg.evaluate("() => ({ rub: $('brisFrimRub').textContent, antal: document.querySelectorAll('.frim').length, fel: [...document.querySelectorAll('.frimFel')].map(e => e.textContent) })")
        print("frimärken alla:", json.dumps(r, ensure_ascii=False)); await pg.screenshot(path="matprov/s62_frim_alla.png")
        print("--- fel ---"); [print(f) for f in fel[:30]]
        await b.close()
asyncio.run(main())
