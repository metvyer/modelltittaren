#!/bin/bash
# 11/12 (Jakob "Kor"): gitterpunkterna fran forhamtningen (forhamta.py, GITTER_UT/<DTG>/<iy>_<ix>.json, ca 650 filer)
# -> Cloudflare R2 thg/<DTG>/. Bara senaste korningen sparas. Sidan laser via mellanservern /r2/thg/<DTG>/<iy>_<ix>.json.
# Kors efter varv 1 (moln/vind) och igen efter varv 2 (med T + q - skriver over samma filer).
set -e
E="https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B="s3://modelltittaren-data"; U="${GITTER_UT:-gitterut}"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
if [ -z "$AWS_ACCESS_KEY_ID" ]; then echo "R2: ingen nyckel - hoppar over gittret"; exit 0; fi
[ -d "$U" ] || { echo "R2: inget gitter ($U saknas)"; exit 0; }
DTG=$(ls "$U" | grep -E '^[0-9]{8}T[0-9]{2}Z$' | sort | tail -1)
[ -n "$DTG" ] || { echo "R2: ingen gitterkorning"; exit 0; }
t0=$(date +%s); N=$(ls "$U/$DTG" | wc -l)
aws s3 cp --recursive "$U/$DTG" "$B/thg/$DTG" --endpoint-url "$E" --content-type application/json --only-show-errors
for k in $(aws s3 ls "$B/thg/" --endpoint-url "$E" | awk '/PRE/{print $2}' | tr -d / | grep -v "^$DTG$"); do
  echo "R2: tar bort gitter $k"; aws s3 rm --recursive "$B/thg/$k" --endpoint-url "$E" --only-show-errors
done
echo "R2: gitter $DTG, $N filer, $(du -sm "$U/$DTG" | cut -f1) MB pa $(( $(date +%s) - t0 )) s"
