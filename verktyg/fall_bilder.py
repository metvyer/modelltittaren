# Sparat fall (2/12): skärmbilder från Modelltittaren-sidan till ut/fall/<ID>/sida_*.png (+ .json med rubrik).
# Radar (SMHI, met.no) och satellit (cloudType, geocolour) = senaste bilden när skriptet körs (tidsstämpel i namnet,
# så bilderna samlas under dagen). MEPS-kartor (Karta MBR0) för 09, 12, 15 och 18Z.
import asyncio, json, os, time
from datetime import datetime, timezone
from playwright.async_api import async_playwright
ID = os.environ.get("FALL_ID", "2026-12-02-isbildning"); UT = os.path.join("ut", "fall", ID); os.makedirs(UT, exist_ok=True)
NU = datetime.now(timezone.utc); HHMM = NU.strftime("%H%M")
BBOX = (62.6, 12.0, 71.2, 31.0)   # lat0, lon0, lat1, lon1 - norra Skandinavien + Finland

ZOOM = f"""() => {{ const p = [[{BBOX[0]}, {BBOX[1]}], [{BBOX[0]}, {BBOX[3]}], [{BBOX[2]}, {BBOX[1]}], [{BBOX[2]}, {BBOX[3]}], [{BBOX[2]}, 22]].map(([a, b]) => rutaF(a, b));
  const x0 = Math.min(...p.map(q => q.fx)), x1 = Math.max(...p.map(q => q.fx)), y1 = Math.max(...p.map(q => q.fy)), y0 = Math.min(...p.map(q => q.fy));
  const w = Math.max(x1 - x0, (y1 - y0) / kartAspekt()); satVb(x0 - (w - (x1 - x0)) / 2, KY - 1 - y1, w); }}"""


def meta(namn, rubrik, auto=""):
    json.dump({"rubrik": rubrik, "auto": auto}, open(os.path.join(UT, namn + ".json"), "w", encoding="utf-8"), ensure_ascii=False)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); s = await b.new_page(viewport={"width": 1300, "height": 1250}); fel = []
        s.on("pageerror", lambda e: fel.append(str(e)[:200]))
        await s.goto("https://metvyer.github.io/modelltittaren/?t=" + str(int(time.time()))); await s.wait_for_timeout(6000)
        stang = "for (const id of ['testskyltOk','valkommenOk']) { const e = document.getElementById(id); if (e && e.offsetParent) e.click(); } const t = document.getElementById('testskylt'); if (t) t.hidden = true;"
        await s.evaluate(stang)
        karta = s.locator("#karta")
        # --- radar och satellit: senaste bilden ---
        for lage, kalla, rub in [("rad", "smhi", "Radar SMHI"), ("rad", "metno", "Radar met.no"), ("sat", "cloudtype", "Satellit cloudType RGB"), ("sat", "geocolour", "Satellit Geocolour")]:
            try:
                await s.evaluate(f"bytLage('{lage}')"); await s.wait_for_timeout(2500); await s.evaluate(stang)
                await s.evaluate(f"const k = $('obsKalla'); k.value = '{kalla}'; k.dispatchEvent(new Event('change'))"); await s.wait_for_timeout(1500)
                await s.evaluate(ZOOM); await s.wait_for_timeout(1000)
                l = await s.evaluate("() => { const r = $('obsLangd') || document.querySelector('[id^=obsLangd]'); return !!r; }")
                await s.evaluate("try { OBS.langd = 1; obsLadda(true); } catch (e) {}"); await s.wait_for_timeout(16000)
                tid = await s.evaluate("($('obsTid') && $('obsTid').textContent) || ''")
                namn = f"sida_{lage}_{kalla}_{HHMM}"; await karta.screenshot(path=os.path.join(UT, namn + ".png"))
                meta(namn, f"{rub} {NU:%H:%M}Z", ("Bildtid: " + tid) if tid else ""); print("ok", namn, tid)
            except Exception as e: print("fel", lage, kalla, e)
        # --- MEPS-kartor (Karta MBR0) ---
        try:
            await s.evaluate("bytLage('m0')"); await s.wait_for_timeout(4000); await s.evaluate(stang)
            await s.evaluate("m0Uppdatera()"); await s.wait_for_timeout(8000)
            dtg = await s.evaluate("M0F.dtg")
            for v, rub in [("isMax", "MEPS nivå för kraftigast isbildning"), ("isBott", "MEPS isbildning, undre gräns"), ("isTopp", "MEPS isbildning, övre gräns"), ("t850", "MEPS temperatur 850 hPa"), ("regn", "MEPS regn")]:
                for hh in ([9, 12, 15, 18] if v in ("isMax", "regn") else [12, 15]):
                    tid = datetime(2026, 12, 2, hh, tzinfo=timezone.utc)
                    if await s.evaluate("(tid) => Date.parse(tid) < M0F.t0", tid.isoformat().replace("+00:00", "Z")): continue
                    await s.evaluate("([v, tid]) => { M0F.v = v; M0F.t = Math.round((Date.parse(tid) - M0F.t0) / 3600e3); m0Uppdatera(); }", [v, tid.isoformat().replace("+00:00", "Z")])
                    for _ in range(30):
                        await s.wait_for_timeout(2000)
                        st = await s.evaluate("($('m0Status') && $('m0Status').textContent) || ''")
                        if not st or "klar" in st.lower() or "kunde inte" in st.lower(): break
                    await s.evaluate(ZOOM); await s.wait_for_timeout(2500)
                    namn = f"sida_m0_{v}_{hh:02d}"; await karta.screenshot(path=os.path.join(UT, namn + ".png"))
                    meta(namn, f"{rub} {hh:02d}Z", f"MEPS {dtg}, Karta MBR0"); print("ok", namn, dtg)
        except Exception as e: print("fel m0", e)
        print("JS-fel:", fel[:5]); await b.close()
asyncio.run(main())
