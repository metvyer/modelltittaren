#!/bin/bash
# 11/12 (Jakob "Kor"): gitterpunkterna fran forhamtningen (forhamta.py, GITTER_UT/<DTG>/<iy>_<ix>.json, ca 650 filer)
# -> Cloudflare R2 thg/<DTG>/. 13/12: TVA korningar sparas (den nya och den narmast fore) - sidan anvander forra
# korningens gitter medan nasta korning hamtas (th/index.json "gitterForra"), sa filerna far inte forsvinna for tidigt. Sidan laser via mellanservern /r2/thg/<DTG>/<iy>_<ix>.json.
# Kors EN gang per jobb, efter varv 2 (11/12 kvall - forut aven efter varv 1).
set -e
E="https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B="s3://modelltittaren-data"; U="${GITTER_UT:-gitterut}"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
if [ -z "$AWS_ACCESS_KEY_ID" ]; then echo "R2: ingen nyckel - hoppar over gittret"; exit 0; fi
[ -d "$U" ] || { echo "R2: inget gitter ($U saknas)"; exit 0; }
DTG=$(ls "$U" | grep -E '^[0-9]{8}T[0-9]{2}Z$' | sort | tail -1)
[ -n "$DTG" ] || { echo "R2: ingen gitterkorning"; exit 0; }
t0=$(date +%s); N=$(ls "$U/$DTG" | wc -l)
aws s3 cp --recursive "$U/$DTG" "$B/thg/$DTG" --endpoint-url "$E" --content-type application/json --only-show-errors
for k in $(aws s3 ls "$B/thg/" --endpoint-url "$E" | awk '/PRE/{print $2}' | tr -d / | grep -v "^$DTG$" | sort | head -n -1); do
  echo "R2: tar bort gitter $k"; aws s3 rm --recursive "$B/thg/$k" --endpoint-url "$E" --only-show-errors
done
# 11/12 kväll: filerna ligger nu i R2 - tala om det för sidan (th/index.json) och för flödet (sparar grenen data igen)
python3 - "$DTG" <<'PY'
import json, os, sys
p = "forhamtat/th/index.json"
try:
    i = json.load(open(p, encoding="utf-8"))
    if i.get("dtg") == sys.argv[1] and not i.get("gitterUte"):
        i["gitterUte"] = True
        i.pop("gitterForra", None)   # 13/12: nya korningens gitter ligger ute - forra behovs inte langre
        json.dump(i, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a").write("andrat=ja\n")
except Exception as e:
    print("R2: kunde inte satta gitterUte:", e)
PY
echo "R2: gitter $DTG, $N filer, $(du -sm "$U/$DTG" | cut -f1) MB pa $(( $(date +%s) - t0 )) s"
