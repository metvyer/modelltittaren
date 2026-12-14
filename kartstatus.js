// ===================================================================
//  RUTA MITT I KARTAN NÄR DET INTE FINNS NÅGOT ATT RITA (7/12, Jakob "Kör")
//  Gäller Favoriter, Ensemble, MBR0 och fältet på kartan i Profil. Läser samma statustexter som raderna under
//  kartan (de blir aldrig mer exakta än så), visar en snurra medan något hämtas, skärper texten när met.no är
//  långsamt (12 s) eller inte svarar (60 s), och har knappen Försök igen vid fel. Försvinner så fort något ritas.
//  Radar och satellit har egna meddelanden och berörs inte.
// ===================================================================
const KS = { start: 0, sist: "", stangd: "" };   // stangd = texten rutan stängdes vid (14/12, ×-knappen)
function ksLage() {
  if (typeof lage === "undefined") return null;
  if (lage === "p") { const fv = typeof fav !== "undefined" && fav, img = $("kProb") && $("kProb").querySelector("image");
    const st = $("pStatus"), k = st ? st.className : "";
    return { har: !!img, text: st ? st.textContent.trim() : "", vant: /stVant/.test(k), fel: /fel/.test(k), metno: !fv || /met\.no|thredds/i.test(st ? st.textContent : ""),
      // 14/12 (Jakob felrapport 19): med en kombination (t.ex. fartygsnedisning) körde knappen den vanliga favoriten -
      // ingenting hände och rutan satt kvar. Nu fortsätter den kombinationens hämtning (eller detaljrutan).
      igen: () => { const ko = typeof komboAktiv === "function" && komboAktiv();
        if (ko && fv && P.detalj && typeof favDetaljHamta === "function") favDetaljHamta();
        else if (ko) komboHamta(false);
        else if (fv) { svAutoSenast = ""; SVT = 0; svAuto(); } else probHamta(); } };
  }
  if (lage === "m0") { const img = $("kM0") && $("kM0").querySelector("image"), t = (typeof M0F !== "undefined" && M0F.laddar) || ($("m0Status") ? $("m0Status").textContent.trim() : "");
    return { har: !!img, text: t, vant: !!(M0F && M0F.laddar) || /…\s*$/.test(t), fel: /^Kunde inte|svarar inte/i.test(t), metno: true, igen: () => { M0F.koll = 0; m0Uppdatera(); } };
  }
  if ((lage === "th" || lage === "taf") && typeof PF !== "undefined" && PF.v) { const img = $("kProfF") && $("kProfF").querySelector("image"), e = $("kartTidProf");
    const t = e && !e.hidden ? e.textContent.trim() : "Hämtar det förhämtade fältet …";
    return { har: !!img, text: t, vant: !img && !/inte|Kunde/i.test(t), fel: /Kunde inte|svarar inte|finns inte/i.test(t), metno: false, igen: () => { PF.nyckel = ""; pfUppdatera(); } };
  }
  return null;
}
function ksUppdatera() {
  const box = $("kartLadd"); if (!box) return;
  const L = ksLage();
  if (!L || L.har || !L.text) { box.hidden = true; KS.start = 0; KS.sist = ""; return; }
  if (L.vant) { if (!KS.start) KS.start = Date.now(); } else KS.start = 0;
  const sek = KS.start ? (Date.now() - KS.start) / 1000 : 0;
  let extra = "";
  if (L.vant && L.metno && sek > 60) extra = "met.no (thredds) svarar inte just nu – det kan vara en driftstörning hos MET Norway." + (lage === "p" && fav ? "" : " Favoriter har förhämtat data som fungerar ändå.");
  else if (L.vant && L.metno && sek > 12) extra = "met.no (thredds) svarar långsamt – väntar …";
  const nyckel = L.text + "|" + extra + "|" + L.vant + "|" + L.fel;
  if (KS.stangd && KS.stangd === L.text) { box.hidden = true; return; }   // stängd med × - visas igen när statusen ändras
  KS.stangd = "";
  if (nyckel === KS.sist && !box.hidden) return; KS.sist = nyckel;
  box.textContent = "";
  { const x = document.createElement("button"); x.className = "ksStang"; x.textContent = "×"; x.title = "Stäng rutan (statusen står kvar under kartan)";
    x.setAttribute("aria-label", "Stäng"); x.addEventListener("click", () => { KS.stangd = L.text; box.hidden = true; }); box.append(x); }
  if (L.vant) { const s = document.createElement("span"); s.className = "ksSnurra"; s.setAttribute("aria-hidden", "true"); box.append(s); }
  const t = document.createElement("div"); t.className = "ksText"; t.textContent = L.text; box.append(t);
  if (extra) { const x = document.createElement("div"); x.className = "ksExtra"; x.textContent = extra; box.append(x); }
  if (L.fel || (L.vant && sek > 60)) { const b = document.createElement("button"); b.className = "sek liten"; b.textContent = "Försök igen"; b.addEventListener("click", () => { KS.start = 0; KS.sist = ""; b.disabled = true; b.textContent = "Försöker igen …"; try { L.igen(); } catch (e) { b.disabled = false; b.textContent = "Försök igen"; } }); box.append(b); }
  box.classList.toggle("ksFel", !!L.fel); box.hidden = false;
}
setInterval(() => { if (!document.hidden) ksUppdatera(); }, 500);
