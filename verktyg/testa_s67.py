# S67 (2/12): nederbördstyp - Karta MBR0 (ptyp), Favoriter (Snö/Underkylt), Sannolikhet (ptUnder från met.no).
import asyncio, time, os, json
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S67'); os.makedirs("matprov", exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={"width": 1400, "height": 1100}); fel = []
        pg.on("pageerror", lambda e: fel.append("JS: " + str(e)[:300]))
        await pg.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await pg.wait_for_timeout(5000)
        await pg.evaluate("document.getElementById('testskylt') && (document.getElementById('testskylt').hidden = true)")
        print("fel vid start:", fel[:5]); print("opt:", await pg.evaluate("[...$('m0Param').options].map(o => o.value).includes('ptyp')"), await pg.evaluate("typeof PPARAM !== 'undefined' && !!PPARAM.ptSno"))
        await pg.evaluate("bytLage('m0')"); await pg.wait_for_timeout(3000)
        await pg.evaluate("const s = $('m0Param'); s.value = 'ptyp'; s.dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(15000)
        print("m0:", await pg.evaluate("[M0F.v, $('m0Forkl').innerText.slice(0, 200), (M0F.data ? [...new Set(Array.from(M0F.data).filter(isFinite))].sort() : null)]"))
        await pg.screenshot(path="matprov/s67_m0.png")
        await pg.evaluate("bytLage('f')"); await pg.wait_for_timeout(4000)
        print("fav rad:", await pg.evaluate("$('favPtyp') && $('favPtyp').innerText"))
        for v in ["ptSno", "ptUnder"]:
            ok = await pg.evaluate(f"(() => {{ const b = document.querySelector('#favPtyp button[data-v={v}]'); if (b) b.click(); return !!b; }})()"); await pg.wait_for_timeout(25000 if ok else 100)
            print(v, await pg.evaluate("[$('pParam').value, $('pVisa').value, ($('status') || {}).textContent, $('pSam') ? $('pSam').textContent.slice(0, 200) : '']"))
            await pg.screenshot(path=f"matprov/s67_{v}.png")
        print("--- fel ---"); [print(f) for f in fel[:20]]
        await b.close()
asyncio.run(main())
