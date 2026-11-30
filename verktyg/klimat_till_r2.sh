#!/bin/bash
# NYTT 30/11: klimatarkivet (verktyg/klimat.py) -> Cloudflare R2 klimat/. Nyckeln R2_ID / R2_HEMLIG = GitHub-secrets.
# Hamtar forst befintligt klimat/index.json (sa att nya stationer laggs till listan), sedan kor klimat.py, sedan upp.
set -e
E="https://64ff6e697fe9bcc9d141dd2798b79eee.r2.cloudflarestorage.com"; B="s3://modelltittaren-data"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
if [ -z "$AWS_ACCESS_KEY_ID" ]; then echo "R2: ingen nyckel - hoppar over"; exit 1; fi
mkdir -p ut
aws s3 cp "$B/klimat/index.json" ut/klimat_index.json --endpoint-url "$E" --only-show-errors || echo '{"stationer": []}' > ut/klimat_index.json
python3 verktyg/klimat.py "$1"
t0=$(date +%s)
aws s3 cp --recursive ut/klimat "$B/klimat" --endpoint-url "$E" --only-show-errors --exclude "index.json"
aws s3 cp ut/klimat/index.json "$B/klimat/index.json" --endpoint-url "$E" --content-type application/json --only-show-errors
echo "R2: klimat uppladdat pa $(( $(date +%s) - t0 )) s"
