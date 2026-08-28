#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
parts_dir="$project_root/source-assets/video-parts"
output_file="$project_root/public/conscious-log-working-knowledge.mp4"
expected_sha="6002abfc97ecbecacf81d76083608f602a5f425ac359d5e78219b0238c1dca37"

tmp_file="$(mktemp)"
trap 'rm -f "$tmp_file"' EXIT

LC_ALL=C find "$parts_dir" -maxdepth 1 -type f -name 'conscious-log-working-knowledge.mp4.part-*' -print0 \
  | sort -z \
  | xargs -0 cat > "$tmp_file"

actual_sha="$(sha256sum "$tmp_file" | awk '{print $1}')"
if [[ "$actual_sha" != "$expected_sha" ]]; then
  echo "Video reconstruction failed checksum verification." >&2
  exit 1
fi

mv "$tmp_file" "$output_file"
trap - EXIT
echo "Restored the original video at $output_file"

