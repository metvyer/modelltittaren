# S44 (30/11): isbildningen (isb + isbFL) over hela modellomradet ur 06Z-korningen - skarmbilder for egen jamforelse (privat)
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S44')
DTG = "20261130T06Z"; TIDER = ["2026-11-30T12:00:00Z", "2026-12-02T18:00:00Z"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1300}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(6000)
        await s.evaluate("for (const id of ['testskyltOk','valkommenOk']) { const e = document.getElementById(id); if (e && e.offsetParent) e.click(); }")
        await s.evaluate("bytLage('m0')"); await s.wait_for_timeout(3000)
        await s.evaluate("for (const id of ['testskyltOk','valkommenOk']) { const e = document.getElementById(id); if (e && e.offsetParent) e.click(); }")
        print("korning:", await s.evaluate(f"""async () => {{ const n = await antalTider('{DTG}'); M0F.dtg = '{DTG}'; M0F.nt = n; M0F.t0 = dtgDatum('{DTG}').getTime(); M0F.koll = Date.now(); M0F.data = null; return n; }}"""))
        for i, tid in enumerate(TIDER):
            for v in ["isb", "isbFL"]:
                await s.evaluate("""([tid, v]) => { M0F.v = v; M0F.t = Math.round((Date.parse(tid) - M0F.t0) / 3600e3); m0Uppdatera(); }""", [tid, v])
                st = ""
                for _ in range(150):
                    await s.wait_for_timeout(4000)
                    st = await s.evaluate("$('m0Status').textContent")
                    if "klar" in st or "Kunde inte" in st or (v == "isbFL" and st == ""): break
                await s.evaluate("$('zHem').click()"); await s.wait_for_timeout(1500)
                stat = await s.evaluate("""() => { const d = M0F.data, K = [0.15, 0.6, 2.5, 7.5], c = [0,0,0,0]; let n = 0;
                  for (const w of d) { if (!isFinite(w)) continue; n++; for (let k = 0; k < 4; k++) if (w >= K[k]) c[k]++; }
                  return M0F.v === 'isb' ? 'andel ≥0,15/0,6/2,5/7,5: ' + c.map(x => (100 * x / n).toFixed(1) + '%').join(' / ') : 'FL-punkter: ' + n; }""")
                print(tid, v, "| korning", await s.evaluate("M0F.dtg"), "t", await s.evaluate("M0F.t"), "|", st[:170], "|", stat)
                await s.screenshot(path=f"matprov/s44_{i}_{v}.png")
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
