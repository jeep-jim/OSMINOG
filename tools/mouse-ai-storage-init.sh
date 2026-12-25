#!/usr/bin/env bash
# Run only on the authorized Mouse service account. No sudo, no deletion,
# no change to existing services or to AvtoCena.
set -euo pipefail
[[ "$(id -un)" == osminog ]] || { echo 'Mouse service account required' >&2; exit 1; }
base=/opt/osminog
[[ -d "$base" && ! -L "$base" && "$(realpath "$base")" == "$base" ]] || { echo 'Invalid Mouse service root' >&2; exit 1; }
dir="$base/mouse-ai-models"
[[ ! -L "$dir" ]] || { echo 'Refusing symlink' >&2; exit 1; }
umask 027
mkdir -p -- "$dir"
[[ "$(realpath "$dir")" == "$dir" && -O "$dir" ]] || { echo 'Invalid storage owner or path' >&2; exit 1; }
marker="$dir/НЕ_УДАЛЯТЬ_MOUSE_AI.txt"
if [[ ! -e "$marker" && ! -L "$marker" ]]; then
 (set -o noclobber; printf '%s\n' 'MOUSE AI — хранилище моделей самостоятельного ИИ Mouse. НЕ УДАЛЯТЬ при очистке видео и временных файлов. Отдельно от АвтоЦены. Не хранить здесь данные пользователей.' > "$marker")
fi
[[ -f "$marker" && ! -L "$marker" ]] || { echo 'Invalid protection marker' >&2; exit 1; }
df -h -- "$dir"
printf 'Mouse AI storage: %s\n' "$dir"
