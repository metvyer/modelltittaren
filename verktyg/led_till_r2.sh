#!/bin/bash
# NYTT 28/11: ledskiktskartan fran forhamta.py led -> Cloudflare R2 (led/<DTG>/ + led/index.json).
# Behaller de 4 senaste korningarna. Samma nyckel som till_r2.sh (R2_ID / R2_HEMLIG, bara den lagringen).
set -e
E="https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B="s3://modelltittaren-data"; SPARA=4
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
if [ -z "$AWS_ACCESS_KEY_ID" ]; then echo "R2: ingen nyckel - hoppar over"; exit 0; fi
DTG=$(python3 -c "import json;print(json.load(open('forhamtat/led/index.json'))['dtg'])")
t0=$(date +%s)
aws s3 cp --recursive "forhamtat/led/$DTG" "$B/led/$DTG" --endpoint-url "$E" --only-show-errors
KOR=$(aws s3 ls "$B/led/" --endpoint-url "$E" | awk '/PRE/{print $2}' | tr -d / | grep -E '^[0-9]{8}T[0-9]{2}Z$' | sort)
for k in $(echo "$KOR" | head -n -$SPARA); do echo "R2: tar bort led/$k"; aws s3 rm --recursive "$B/led/$k" --endpoint-url "$E" --only-show-errors; done
SPARADE=$(echo "$KOR" | tail -n $SPARA | tr '\n' ' ')
python3 - "$SPARADE" <<'PY'
import json, sys
i = json.load(open("forhamtat/led/index.json")); i["korningar"] = sys.argv[1].split()
json.dump(i, open("/tmp/led_index.json", "w"), ensure_ascii=False)
PY
aws s3 cp /tmp/led_index.json "$B/led/index.json" --endpoint-url "$E" --content-type application/json --only-show-errors
echo "R2: Ledskikt $DTG uppladdad pa $(( $(date +%s) - t0 )) s, sparade: $SPARADE"
