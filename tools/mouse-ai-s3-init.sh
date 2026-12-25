#!/usr/bin/env bash
# Mouse model namespace in the existing REG Object Storage service.
# No account/bucket creation, policy changes, deletion, system disk writes,
# enumeration of unrelated objects, or model downloads.
set -euo pipefail
umask 077
[[ -n "${AWS_ACCESS_KEY_ID:-}" && -n "${AWS_SECRET_ACCESS_KEY:-}" ]] || { echo 'BLOCKED: Mouse REG S3 credentials are not configured'; exit 2; }
export AWS_DEFAULT_REGION=us-east-1 AWS_EC2_METADATA_DISABLED=true AWS_MAX_ATTEMPTS=1 AWS_PAGER=''
unset AWS_SESSION_TOKEN AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ENDPOINT_URL AWS_ENDPOINT_URL_S3
endpoint='https://s3.regru.cloud'
bucket='avtocena-staging-8120751'
key='Mouse-AI-Models/НЕ_УДАЛЯТЬ_MOUSE_AI.txt'
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '[default]\ns3 =\n    addressing_style = path\n' > "$tmp/config"
export AWS_CONFIG_FILE="$tmp/config" AWS_SHARED_CREDENTIALS_FILE="$tmp/credentials"
printf '%s\n' 'MOUSE AI — модели самостоятельного ИИ Mouse. НЕ УДАЛЯТЬ. Отдельный префикс вне каталога АвтоЦены. Не хранить здесь персональные данные, рабочие файлы, фотографии или видео. Вычисления выполняются на устройствах пользователей.' > "$tmp/marker"
s3() { aws --endpoint-url "$endpoint" --region us-east-1 --no-cli-pager --cli-connect-timeout 10 --cli-read-timeout 20 s3api "$@"; }
if s3 put-object --bucket "$bucket" --key "$key" --body "$tmp/marker" --content-type 'text/plain; charset=utf-8' --if-none-match '*' > "$tmp/put" 2>"$tmp/error"; then
  echo 'Marker created with conditional PUT'
elif grep -Eq 'PreconditionFailed|\(412\)' "$tmp/error"; then
  echo 'Marker already exists; checking unchanged content'
else
  echo 'BLOCKED: conditional REG S3 write failed; no fallback write attempted'
  exit 3
fi
expected=$(wc -c < "$tmp/marker" | tr -d ' ')
size=$(s3 head-object --bucket "$bucket" --key "$key" --query ContentLength --output text 2>"$tmp/error") || { echo 'BLOCKED: marker verification HEAD failed'; exit 4; }
[[ "$size" == "$expected" ]] || { echo 'BLOCKED: marker size mismatch; existing object untouched'; exit 4; }
s3 get-object --bucket "$bucket" --key "$key" --range "bytes=0-$((expected-1))" "$tmp/readback" > "$tmp/get" 2>"$tmp/error" || { echo 'BLOCKED: marker readback failed'; exit 4; }
cmp -s "$tmp/marker" "$tmp/readback" || { echo 'BLOCKED: marker content mismatch; existing object untouched'; exit 4; }
printf 'VERIFIED: REG S3 prefix Mouse-AI-Models/\n'
printf 'Marker SHA-256: '
sha256sum "$tmp/readback" | cut -d' ' -f1
