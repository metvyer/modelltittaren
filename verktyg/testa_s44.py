# S44 (30/11): isbildningsfaltet (isb) i M0-fliken for tva tider - skarmbilder for egen jamforelse (privat)
import asyncio, time
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S44')
TIDER = ["2026-11-30T12:00:00Z", "2026-12-02T18:00:00Z"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1400, "height": 1100}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)))
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(6000)
        await s.evaluate("bytLage('m0')"); await s.wait_for_timeout(3000)
        try: await s.get_by_text("Jag förstår").click(timeout=3000)
        except Exception: pass
        print("omrade:", await s.evaluate("JSON.stringify(m0Omrade())"))
        for i, tid in enumerate(TIDER):
            await s.evaluate("""async (tid) => { await m0Korning(); M0F.v = 'isb'; if ($('m0Param')) $('m0Param').value = 'isb';
              M0F.t = Math.round((Date.parse(tid) - M0F.t0) / 3600e3); m0Uppdatera(); }""", tid)
            for _ in range(120):
                await s.wait_for_timeout(5000)
                st = await s.evaluate("$('m0Status').textContent")
                if "klar" in st or "Kunde inte" in st: break
            print(tid, "| korning", await s.evaluate("M0F.dtg"), "| t", await s.evaluate("M0F.t"), "|", st[:160])
            try: await s.get_by_role("button", name="Hela").first.click(timeout=3000); await s.wait_for_timeout(2000)
            except Exception as e: print("hela:", e)
            await s.screenshot(path=f"matprov/s44_{i}.png", full_page=True)
        print("FEL:", fel[:10]); await b.close()
asyncio.run(main())
