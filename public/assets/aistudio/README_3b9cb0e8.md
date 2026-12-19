# Crestfall

A real-time storybook citadel, built procedurally in three.js. A green river
valley holds a walled market town, a high chapel with twin spires, a three-arch
viaduct, a castle on a crag and a waterfall hidden in the western woods. The
whole world — city blocks, roofs, cliffs, trees, water, textures, banners,
crowds and interiors — is generated in code. No external models or image assets.

Twelve **Places** act as both a camera atlas and a mood board: golden-hour
rooftops, a bunting-strung market, the viaduct, the Whispering Woods, Silverfall,
high peaks, the candlelit archive, the wall guard, the south gate, and violet
twilight and moonlit night over the valley.

![title](https://img.shields.io/badge/three.js-r170-c9a86a) ![license](https://img.shields.io/badge/assets-procedural-8a7b5f)

## Run it

A local HTTP server is required (ES modules + import map).

```powershell
# from K:\Assassin - starts the server and opens the browser
.\run.ps1

# or run the server manually
python -m http.server 5173 --bind 127.0.0.1
# or: npx serve -l 5173 .
```

Open <http://localhost:5173>. An internet connection is needed for the three.js
CDN modules and the Google Fonts; everything else is local.

## Controls

| Input | Action |
| --- | --- |
| Drag / scroll | Orbit / zoom |
| `P` | Open the Places atlas |
| `1`–`9`, `0` | Quick-fly to the first ten places |
| `M` | Cycle mood: golden → twilight → night |
| `T` | Play the 26-second memory sequence |
| `Esc` | Close Places / skip the tour / leave walk mode |
| `V` | Toggle Eagle Vision post-process |
| `C` | Toggle cinematic auto-orbit |
| `U` | Toggle the UE-style look (GTAO, rays, SMAA, DOF) |
| `F` | Walk the streets on foot |
| `H` | Hide the UI |
| Panel | Sun height, haze, bloom, grain, mood, Eagle Vision, cinematic, UE Look |

While on foot: `WASD` / arrows move, `Shift` runs, `Space` jumps, mouse looks,
`E` interacts (ladder, Hourstone, ferry, incline), `V` switches third-person,
`O` enters photo mode (`Enter` captures), `N` toggles the map, `G` fast-travels
to the waypoint, `M` cycles mood, `B` toggles sound, `K` toggles the day cycle,
`R` toggles rain, and `F` or `Esc` returns to the orbit camera.

The **Atmosphere** panel drives the sky/sun, exponential fog, bloom strength and
film grain live. The three moods re-grade the sky, haze, hills, window glow and
exposure together. Eagle Vision swaps in an icy-blue, gold-highlight grade with a
heavier vignette.

### The UE-style look

The **UE Look** toggle (or `U`) switches on the heavyweight render stack:

- **GTAO** — ground-truth ambient occlusion at 60% resolution, grounding the
  palazzi, roofs, timber and street furniture with contact shadows.
- **Image-based lighting** — each mood bakes its painted sky into a PMREM
  environment, so water, gold, glass and stone pick up coloured reflections.
- **Crepuscular rays** — a depth-masked screen-space shaft pass around the
  sun/moon, fed into the bloom chain for natural halation.
- **Depth of field** — a focus-tracking bokeh pass used in photo mode.
- **TAA + SMAA + sharpening** — sub-pixel temporal accumulation whenever the
  photo camera is still, SMAA for moving edges, and an unsharp mask in the final
  grade to keep stone courses crisp.
- **Adaptive exposure and higher shadow resolution** — eye adaptation when the
  camera tilts between sky and street, plus a 3072 px shadow map.

Turn it off for integrated GPUs; the palette, sky, fog, bloom and grade remain.

### Places of Crestfall

The Places overlay (**P**) presents twelve framed destinations. Each card flies
the orbit camera to its viewpoint, sets the matching mood and sun angle, and
hands control back for free orbit. The atlas is responsive, and every card is a
keyboard-focusable button.

I. **Golden Hour** · rooftops of the lower borough  
II. **The Citadel** · a crown of stone above the river  
III. **Market Day** · bunting and awnings in the square  
IV. **The Great Viaduct** · three arches over the green river  
V. **Whispering Woods** · the path beyond the west gate  
VI. **Silverfall** · the waterfall retreat at dusk  
VII. **High Peaks** · the valley from the sentinel ridge  
VIII. **The Archive** · charts and candles in the old hall  
IX. **The Wall Guard** · spears and braziers at twilight  
X. **The South Gate** · lanterns burning on the old wall  
XI. **Twilight** · violet hours over the high chapel  
XII. **Nightfall** · moonrise over the sleeping city

### Memory sequence

Press **T** or the **Tour** button to play a 26-second crane shot through four
movements: Golden Hour over the roofs, down into Market Day, across the Great
Viaduct and up the valley to the Citadel. It opens with a letterbox title card,
tracks chapters and progress along the bottom, and ends looking up at the
castle's keep. `Esc` (or **Skip**) exits at any point; otherwise the camera hands
control back to orbit.

### On foot

Press **F** or the **Walk** button to drop into the piazza at eye level. Movement
collides with the palazzi, townhouse blocks, fountain, market stalls, café
tables, benches, trees and landmarks; mouse look uses pointer lock (drag-to-look
remains as a fallback) and **Shift** sprints. A timber ladder beside the
palazzo's open portal, lit by a bracketed lantern, leads to a rooftop viewpoint
over the city. Press **E** at its foot to climb and **E** again to descend.
**F** or **Esc** returns to the exact orbit pose you left; touch devices get a
drag-look view and an on-screen direction pad.

The south-row palazzo beside the walk spawn has its arched entrance standing
open. Step through it into a lantern-lit great hall that doubles as the chapter
archive: five oak book bays, a rolling ladder, a globe, a map table, a long
banquet table, a fireplace, paintings, candles and a chandelier. The walls and
furniture are solid, and the same doorway leads back out. The rooftop ladder and
its lantern stand beside this portal.

Every one of the twelve Places is reachable on foot. Walkable roads connect the
piazza, palazzo lane, gate avenue, south and north banks, the viaduct deck, the
castle stairs and wall walk, the sentinel ridge, the Whispering Woods and the
Silverfall grotto. The ferry, cliff incline and rooftop ladder are rideable with
**E**; the wayfinder map and compass can be opened with **N**, and **G** fast
travels to the placed waypoint.

## What is in the scene

- **Sky & light** — one shader sky dome with three palettes (golden, twilight,
  night), drifting cirrus, stars, a sun/moon disc, warm directional light, soft
  shadows, hemisphere fill and a cool anti-sun fill. Haze and hill tints follow
  the selected mood.
- **City** — sixteen hand-placed palazzi around a piazza, procedural gable and hip
  roofs with finials, instanced windows, shutters, balconies, doors and chimneys.
  Behind them, a seeded street grid fills the valley with attached townhouses,
  shopfronts, awnings, laundry lines, wall lanterns, rooftop terraces and potted
  plants. Three rings of hills with a vertical haze gradient close the horizon.
- **High chapel** — a fantasy chapel with a rose window, twin spires, a central
  flèche, a clock spire and a chapter house, rising over the market square.
- **The Citadel** — a crag-top castle across the green river, with curtain walls,
  a gatehouse, corner towers, a keep, a watchtower, banners and a stone stair
  down to the water.
- **The Great Viaduct** — a three-arch stone bridge over the river, with a stone
  deck, parapets, lamps, bollards, quays and a lantern-lit riverside road.
- **Whispering Woods** — a seeded pine forest beyond the west gate, with a
  winding path, a brook and lantern-lit timber footbridge, rocks, undergrowth,
  a wayside shrine, drifting mist and fireflies that emerge at night. Wind
  rolls through the canopy and undergrowth, leaves tumble across the trail,
  butterflies drift around the shrine, moths gather at the lamps and an owl
  watches from a bare branch above the brook. The brook adds filtered water,
  branch creaks, woodpeckers and night hoots to the procedural soundscape.
  Rain (**R**) darkens and sheens the trail, fills the ruts with rippling
  puddles, sends canopy drips down through the lantern light and swells the
  brook, with a soft rain hiss and heavier water under the leaves.
- **Silverfall** — a carved rock headland framing a tall waterfall, a dark pool,
  mossy ledges, pines and soft spray. The fall is a custom shader ribbon with a
  glowing foam plane at the pool.
- **Sentinel Ridge** — the walkable high peak above the valley, reached by a
  switchback trail and waystones. Its summit holds a beacon with a living coal
  brazier and drifting embers, a dry-stone windbreak, a split-log bench, a brass
  telescope and a carved panorama plaque, ringed by a cairn field, alpine tufts,
  heather, lichened boulders, shaded snow patches and wind-shaped pines. Eagles
  circle the crags by day, choughs call along the rim, the wind turns colder on
  the climb, and sleet drifts over the summit when rain sweeps the valley.
- **Market & life** — bunting between the façades, five market stalls with
  wind-animated striped awnings, two cafés with parasols, stone benches, a
  fountain, cypress and umbrella pines, rooftop pots, a piazza crowd, circling
  birds, floating dust, a cloaked figure on a roof ridge and the wall guard's
  spears and brazier.
- **The Archive** — the enterable hall's five book bays with hundreds of
  instanced volumes, a rolling ladder, charts, globe, candles, chandelier and
  warm shelf lights.
- **Post** — HDR render → GTAO → light shafts → bokeh → UnrealBloom → ACES tone
  mapping (`OutputPass`) → optional photo TAA → SMAA → custom grade: chromatic
  fringe, sharpening, warm film curve, vignette, grain, Eagle Vision.

## Structure

```
index.html          layout, Places overlay, UI, import map
styles.css          HUD, Places atlas, boot sequence, responsive layout
src/main.js         renderer, camera, composer, places, moods, tour, walk, UI, loop
src/textures.js     procedural canvas textures (plaster, paving, slate, ashlar, awnings…)
src/materials.js    shared PBR palette
src/sky.js          shader sky dome, three mood palettes, sun, shadows, fills
src/geometry.js     shared roof geometry
src/city.js         ground, hero palazzi, instancing, hill rings, world assembly
src/district.js     procedural neighbourhoods, city wall, gates, streets, outskirts
src/interior.js     enterable palazzo shell, great hall, archive, furnishings, colliders
src/scenery.js      river and water shader, viaduct, castle, crag, mountains, riverside
src/landmarks.js    high chapel, twin spires, clock spire, chapter house
src/props.js        banners, bunting, market, fountain, crowd, trees, viewpoint, birds, dust
src/wonders.js      Whispering Woods, Silverfall, wall guard
src/postfx.js       final cinematic / Eagle Vision and light-shaft shaders
src/cinematic.js    PMREM sky environment and static-camera TAA pass
src/util.js         seeded RNG and helpers
```

Deterministic seeds keep the valley identical between reloads. To explore a
different Crestfall, change the seed at the top of `buildWorld` in `src/city.js`,
the `mulberry32` seed in `buildDistricts` in `src/district.js`, or the texture
seed in `src/textures.js`.

## Performance notes

Instanced windows, shutters, balconies, chimneys and books, merged neighbourhood
batches and shared materials keep the scene manageable: roughly 800 meshes,
twenty instanced batches, and about half a million triangles. The river is a
single custom-shader ribbon; the mountains, castle, districts and city wall are
merged meshes. With **UE Look** on, the 3072 px shadow pass, 60%-resolution
GTAO, bloom chain, light shafts and SMAA are the main costs. Turn **UE Look**
off (`U`) for the lighter pipeline; the GTAO resolution, pixel-ratio cap and
shadow size are all defined near the top of `src/main.js` if you want to tune
further.

Built with [three.js](https://threejs.org/) r170. A fan-made technical study;
*Assassin's Creed* is a trademark of Ubisoft.
