# xopc-apps

Official local apps for [xopc](https://github.com/xopcai/xopc). Every package runs from its own
`apps/<slug>/ui` directory in the xopc sandbox, with local assets and host-managed records.

The catalog contains 50 Living Spaces apps across 14 categories, including home, food, shopping, health, travel,
learning, leisure, relationships, and business. Seven flagship/standalone apps (`meeting-notes`, `morning-brief`,
`subscription-tracker`, `reading-list`, `travel-budget`, `habit-streak`, `hydration-fitness`) maintain dedicated
multi-view UIs while sharing `src/bridge.js` and `src/styles.css`. The 43 additional apps are defined in
`src/apps.mjs` and share the upgraded Living Spaces record runtime, inbox banner, and insights engine in `src/`.
Each published archive is self-contained.

## Build and validate

```sh
node scripts/build-catalog.mjs
node scripts/build-catalog.mjs --check
xopc app pack-catalog --dir apps --out dist/app-store-packages
```

The catalog build only updates the apps defined in `src/apps.mjs`. Commit the generated directories
alongside their source changes. Increase the app's own version before publishing new bytes.
Use `xopc app pack-catalog --dir apps --out dist/app-store-packages --app <slug> ...` to stage
only new or updated versions for a Store release. The production Store publisher accepts the
resulting ZIPs and `catalog-packages.json`. The `.xopc/acceptance.json` files describe the real
actions exercised in App Studio.

## App icons

Every manifest points to a distinct square PNG in its own package. The legacy icons remain in their
app directories. The new icon set combines xopc category colors with licensed Lucide glyphs.
To regenerate it, install system Cairo and CairoSVG in a Python environment and run
`XOPC_ICON_PYTHON=/path/to/python node scripts/render-icons.mjs`. Pass one or more app IDs
to regenerate only those icons. The checked-in PNGs are ready to package using Node alone.

## Categories

Set the first category in an app manifest to its primary category. Additional entries give the same
app another discovery path. `categories.json` lists the stable IDs and their Simplified Chinese and
English labels. Keep the standalone Store's app category labels in sync when changing the taxonomy.

## xopc integration

The xopc checkout pins this repository as its `catalog` submodule. New xopc clones can initialize it
with `git submodule update --init catalog`. The xopc build copies `catalog/apps` into its offline
catalog. To use another checkout while developing, set `XOPC_APP_STORE_LOCAL_DIR` to its `apps`
directory.
