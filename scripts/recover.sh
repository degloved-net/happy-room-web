#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/tools.sh"
need curl tar xz unzip node git
game="$(setting game "$HOME/.steam/steam/steamapps/common/Happy Room" "${1:-}")"
data="$game/Happy Room_Data"
[[ -f "$data/globalgamemanagers" ]] || fail "no Happy Room in $game"
grep -aq "$game_unity_version" "$data/globalgamemanagers" \
    || fail "this version of the game was not made with Unity $game_unity_version; change game_unity_version in scripts/tools.sh"
find_unity
remember game "$game"
if [[ -d "$work/project/.git" && -n "$(project_git status --porcelain)" ]]; then
    fail 'work/project has changes that would be lost; save them with scripts/add-patch.sh, or delete work/project/.git to drop them'
fi

fetch https://github.com/AssetRipper/AssetRipper/releases/download/2.1.0/AssetRipper_linux_x64.tar.xz \
    e16805bfc0161f5dd5387c2e8575c8ba3de871b7cb14c2410a9f74df3fa55e6f "$tools/dl/ar.tar.xz"
fetch https://github.com/StArraySharp/ShaderRipper/releases/download/v1.2.6/ShaderRipper-cli-1.2.6-linux-x64.zip \
    4501d785feccbe4daaff6b0c5efa4db6ef99e8ff3d0ebf1a5ec56b8fa8a9c123 "$tools/dl/sr.zip"
fetch https://github.com/facebook/zstd/releases/download/v1.5.7/zstd-1.5.7.tar.gz \
    eb33e51f49a15e023950cd7825ca74a4a2b43db8354825ac24fc1b7ee09e6fa3 "$tools/dl/zstd.tar.gz"
mkdir -p "$tools/fonts"
fetch https://raw.githubusercontent.com/aosp-mirror/platform_frameworks_base/android-4.4.4_r2/data/fonts/DroidSansFallbackFull.ttf \
    97320619b0f1ce4a7cda74cf064a0ce44ef3091287bc42755597e177cccf94c2 "$tools/fonts/DroidSansFallbackFull.ttf"
fetch https://raw.githubusercontent.com/notofonts/noto-fonts/v20201206-phase3/hinted/ttf/NotoSansArabic/NotoSansArabic-Regular.ttf \
    906cd8020d390bf947a9a4101bb89088768eb347fcd4fd5550adcea9a8a8509d "$tools/fonts/NotoSansArabic-Regular.ttf"
fetch https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl/nanumgothic/NanumGothic-Regular.ttf \
    76f45ef4a6bcff344c837c95a7dcc26e017e38b5846d5ae0cdcb5b86be2e2d31 "$tools/fonts/NanumGothic-Regular.ttf"
unpack "$tools/dl/ar.tar.xz" "$tools/assetripper"
unpack "$tools/dl/sr.zip" "$tools/shaderripper"
unpack "$tools/dl/zstd.tar.gz" "$tools/zstd"
chmod +x "$tools/assetripper/AssetRipper.GUI.Free" "$tools/shaderripper/ShaderRipper.Application"
unzstd="$tools/zstd/zstd-1.5.7/build/single_file_libs"
if [[ ! -f "$unzstd/zstddeclib.c" ]]; then (cd "$unzstd" && ./create_single_file_decoder.sh &>/dev/null) || fail "could not prepare zstd in $unzstd"; fi

echo 'recovering the project'
rm -rf "$work/ripped" "$work/shaders" "$work/textures" "$work/programs"
mkdir "$work/ripped"
port=$(node -e 'const s = require("net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); })')
"$tools/assetripper/AssetRipper.GUI.Free" --headless --port "$port" --log-path "$work/assetripper.log" >/dev/null 2>&1 &
ripper=$!
trap 'kill $ripper 2>/dev/null || true' EXIT
curl -s --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null "http://127.0.0.1:$port/"
curl -fs -o /dev/null --data-urlencode "path=$game" "http://127.0.0.1:$port/LoadFolder"
curl -fs -o /dev/null --data-urlencode "path=$work/ripped" "http://127.0.0.1:$port/Export/UnityProject"
kill $ripper
[[ -d "$work/ripped/ExportedProject/Assets/scenes" ]] || fail "AssetRipper failed; see $work/assetripper.log"

echo 'recovering the shaders'
"$tools/shaderripper/ShaderRipper.Application" --game "$game" --shaderlab "$work/shaders" --orig-asm --lang en --jobs 1 \
    > "$work/shaderripper.log" 2>&1 || fail "ShaderRipper failed; see $work/shaderripper.log"
node "$root/scripts/extract-shaders.mjs" "$data" "$work/programs"

echo 'recovering the textures'
node "$root/scripts/extract-textures.mjs" "$data" "$work/textures"

echo 'converting for the web'
node "$root/scripts/prepare.mjs" "$data" "$work/ripped/ExportedProject" "$work/shaders" "$work/programs" "$work/textures" "$tools/fonts" \
    "$(dirname "$unity")/Data/Resources/PackageManager/BuiltInPackages/com.unity.ugui" "$root/overlay" "$work/project"
cp "$unzstd/zstddeclib.c" "$work/project/Assets/WebPort/Plugins/WebGL/zstddeclib.inc"
echo "m_EditorVersion: $unity_version" > "$work/project/ProjectSettings/ProjectVersion.txt"

project_git init -q
printf '/Library/\n/Temp/\n/Logs/\n/obj/\n/UserSettings/\n' > "$work/project/.git/info/exclude"
shopt -s nullglob
for patch in "$root"/patches/*.patch; do
    echo "applying $(basename "$patch")"
    project_git apply "$patch" || fail "$(basename "$patch") does not fit this version of the game"
done
project_git add -A
project_git commit -qm 'recovered and converted'
echo 'ready: now run scripts/build.sh'
