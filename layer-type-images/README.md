# Layer type images

Draws the images of the five layer types in the maps-app Add layer popover:
a tile per layer type, and a details picture with three examples, from Bo
district's chiefdoms and facilities and Bo town's streets and buildings.

Made for maps-app [#3886](https://github.com/dhis2/maps-app/pull/3886),
which shows what each layer type can draw in the Add layer popover
(DHIS2-21453). The output files are maps-app's `public/images/<type>.png`
and `<type>-details.png`.

Plain Node (20.10 or newer, for `--experimental-websocket`) and Google
Chrome, no dependencies, no install step.

## What the images show

Tiles show one place drawn two ways, one at the top left and one at the
bottom right. On the Thematic and Org units tiles, each chiefdom is drawn
whole in one of the two ways. Details pictures show three panels.

| Layer type       | Tile                              | Details                                             |
| ---------------- | --------------------------------- | --------------------------------------------------- |
| Thematic         | Choropleth / bubbles              | Choropleth, bubbles, split by period                |
| Events           | Points by option / donut clusters | Points by option, donut clusters, buffers           |
| Tracked entities | Buildings / relationships         | Buffers, relationships, buildings                   |
| Facilities       | Icons / points with buffers       | Icons by type, points with buffers, catchment areas |
| Org units        | Names / group set colours         | Names, group set colours, two levels                |

Real data, from maps-app-43-1 (Sierra Leone demo database):

- chiefdom boundaries of Bo and its facilities' coordinates;
- ANC 1 Coverage by chiefdom over the last 12 months (thematic);
- the Facility Type group set's icons (facilities);
- building footprints and streets from the basemap, OpenFreeMap Positron,
  the style of the app's OSM Light basemap.

Made up: events and their option set, tracked entities and their
relationships, which buildings are registered, facility places on the
facilities images, the "Area type" group set on the org units images and
the yearly coverage of split by period. The made-up data comes from a seeded
random generator, so every render draws the same images.

## Taking the images

```bash
cd layer-type-images
node fetch-data.js
node --experimental-websocket shot.js images
```

- `fetch-data.js` saves the server's answers in `input/` and the icons in
  `icons/`, then builds `data.js`, which `render.html` reads.
  `node fetch-data.js --offline` only builds `data.js` from `input/`.
  Read-only requests; server from `--baseUrl` or `DHIS2_BASE_URL`
  (maps-app-43-1 by default), account from `DHIS2_USERNAME` and
  `DHIS2_PASSWORD` (admin and district by default).
- `shot.js images` writes the ten images to `out/images` at twice their CSS
  size (512 × 512 tiles, 576 × 320 details), as maps-app uses them. Name
  scenes to render only those (`shot.js images thematic events-details`),
  and change the scale or folder with `--scale=4` and `--out=<folder>`.
- Chrome is `google-chrome`, or the `CHROME` variable. It runs headless on
  port 9334 with its profile in `.chrome/`, and draws the basemap through
  SwiftShader, so no GPU is needed.
- Open `render.html?s=<scene>&w=256&h=256` (details: `w=288&h=160`) in Chrome
  to see one scene while changing it.

Then copy the images to maps-app:

```bash
cp out/images/*.png <maps-app>/public/images/
```

The same data and code draw the same files, byte for byte, so `git status`
in maps-app shows only the images that changed.

## Sheets

Pages that put the images side by side, to compare them or share them:

```bash
node --experimental-websocket shot.js page sheets/tiles.html 1060x200
node --experimental-websocket shot.js page 'sheets/tiles.html?before=out/before' 1150x404 --out=out/before-after.png
node --experimental-websocket shot.js images thematic-details events-details trackedentities-details facilities-details orgunits-details --scale=4 --out=out/large
node --experimental-websocket shot.js page 'sheets/details.html?dir=out/large' 634x1478 --out=out/details.png
```

- `sheets/tiles.html` shows the tiles at their size in the popover (140 px)
  and in its list (40 px). `?dir=<folder>` picks the images, `out/images` by
  default; `?before=<folder>` adds a Before row above them.
- `sheets/details.html` shows the details pictures with their panel names.
  Render them at `--scale=4` first so they stay sharp at the sheet's size.
- Before images from maps-app master:

    ```bash
    mkdir -p out/before
    for t in thematic events trackedentities facilities orgunits; do
        git -C <maps-app> show origin/master:public/images/$t.png > out/before/$t.png
    done
    ```

The maps-app PR screenshots of the popover are taken by Cypress, in
maps-app's `pr-screenshots` branch (`DHIS2-21453/screenshots.cy.js`).
