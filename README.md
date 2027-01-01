## happy room web port

![](screenshot.png)

you need your own copy of [happy room](https://store.steampowered.com/app/550010/) (the linux version) and [unity](https://unity.com/releases/editor/archive) 2021.3.45f2 with webgl build support

`recover.sh` takes your game folder. it puts the project in `work/project` and converts it for the web

`build.sh` makes `build/web` and `build/web-lite`, which is the same game for weak computers, without sound and with smaller textures. it also makes both as single html files you can open without a server, `build/happy-room.html` and `build/happy-room-lite.html`

```bash
bash scripts/recover.sh "/path/to/Happy Room"
bash scripts/build.sh
```

if unity isn't in `~/Unity/Hub/Editor`, put `UNITY=/path/to/Unity` before the first command. paths are saved in gitignored `work`

when the game updates, run both again. save your changes as a patch first (see below), `recover.sh` starts over

if the build hangs, run `bash scripts/fix-unity-hang.sh` and build again

needs linux and `curl tar xz unzip node git dpkg-deb`

## changes

make changes in `work/project`, then run

```bash
bash scripts/add-patch.sh some-name
```

to add the patch