# S53 (1/12): gällande TAF ESDF och sidans timtillstånd (tafTolka/tafTimmar) - varför rött till 14Z?
import asyncio, time, json
from playwright.async_api import async_playwright
open('sida.md', 'w').write('S53')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page()
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(4000)
        r = await s.evaluate("""async () => { const j = await (await fetch(TAF_MS + 'taf?ids=ESDF')).json(); const t = j.filter(x => x.rawTAF).sort((a,b) => (b.issueTime||'').localeCompare(a.issueTime||''))[0];
          const T = tafTolka(t.rawTAF); const h = tafTimmar(T).map(x => [new Date(x.t).toISOString().slice(8,13), x.sikt, x.bas, tafKat(x.sikt, x.bas)]);
          return { raw: t.rawTAF, grupper: T.grupper.map(g => [g.typ, g.prob||'', new Date(g.fran).toISOString().slice(8,16), new Date(g.till).toISOString().slice(8,16), JSON.stringify(g.v)]), h, gr: TAFS.gr }; }""")
        print("TAF:", r["raw"]); print("gränser:", r["gr"])
        for g in r["grupper"]: print("  grupp", g)
        for h in r["h"]: print("  timme", h)
        await b.close()
asyncio.run(main())
