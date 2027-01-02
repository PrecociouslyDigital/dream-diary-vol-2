# Dream diary

Each dream becomes a short first-person game that runs in a browser. Each visit opens on a random dream. When one ends, another starts. The player sees every dream once before any comes round again, in a new order each time, and never the same one twice in a row.

## How a dream gets made

1. The dreamer describes a dream and names one to three shots that stand out.
2. Claude builds those shots and sends pictures. The two iterate until the shots look right to the dreamer.
3. Claude builds the rest of the game around the shots, with guidance.
4. The dreamer does a final pass, and may add voice lines or music.
5. Publish.

The dreamer wants to be hands-off. Pick an answer, build it, show a picture, and say what you assumed. Send each shot as soon as it is worth looking at.

## Taste

- Write no text in the game: no labels, instructions or explanations. Players already know first-person controls. Lettering that comes with a found model is fine. The exceptions are the loading screen, the pause menu with its list of keys, the report in Tradition, and lines the dreamer wrote for a character, which `say` shows as subtitles.
- Kitbash from free libraries before modelling anything by hand.
- Work from photos of the real thing. The dreamer notices when a door, a window frame or a pavement is the wrong kind.
- Use cars that someone modelled by hand. Scanned ones looked bad.
- Keep what the dreamer described, however odd. Ask about nothing the dream leaves open; choose something and mention it.

## Commands

- `npm run search -- <model|material|sky> <query>...` searches Poly Haven, ambientCG and Objaverse. It saves a numbered contact sheet to `.cache/search/`.
- `npm run inspect -- <ref>...` takes a model that `search` found, by its Objaverse uid or Poly Haven id. It saves pictures of it from four sides to `.cache/inspect/`, and lists its size, skeleton, animations and materials. Run it before adding a model to the manifest.
- `npm run assets` downloads and shrinks whatever is new or changed in `assets.manifest.ts`, and writes `CREDITS.md`. It keeps track in `assets.lock.json`, so commit that too.
- `npm run shoot -- <scene>...` saves a picture of each scene's shot to `shots/`. Add a time, as in `shop-clerk@2.4`, to see that many seconds in. Add a spot, as in `mall:-12,0,1.2,0,-25,64,2`, to take a picture from there. The numbers are x, y, z, yaw, pitch, fov and seconds, and several spots in one scene load it once. `npm run shoot -- gallery` draws every model with its name and size, and `gallery=gondola,skiff` draws only those.
- `npm run check` type-checks and runs the tests. The tests walk through each place with the real physics, so run them after moving anything solid.
- `npm run play -- <scene> <keys> <seconds>` plays the game in a real browser. It reports errors, how long frames took in each scene, and how many triangles each scene drew in a frame, at most and usually. `npm run play -- 'street&at=0,10.2,1.3' KeyW 30` starts at a chosen spot.
- `npm run skip -- <scene> <times> [<seconds>]` skips through the dreams faster than they load. It checks that the loading screen comes up, and lists the longest pauses. The seconds hold up each download. Run it after changing how anything loads.
- `npm run weigh -- <scene>` lists the shapes that cost the most triangles in one frame. Run it when a scene gets heavy.
- `npm run overlaps -- <scene> [<x,y,z>] [<metres>]` finds surfaces that lie in the same place, which flicker as the player moves. Run it after building something out of boxes.
- `npm run handover -- <scene> <keys>` ends a dream with those keys, such as `Tab,Tab`, and saves `shots/handover.png`. It shows how the next dream comes in, slowed down. It takes about two minutes.
- `npm run phone -- <taps>...` saves `shots/phone.png`, a picture of the maps app for each list of taps, such as `400,1810+300,472`. `open` is the app as it starts. The grey bars that pulse are not in it.
- `npm run report` saves pictures of the report from the Tradition dream, blank and filled in, to `shots/`. It also builds `shots/report.html`, where you can fill it in with the mouse.
- `npm run playtest -- <scene> [<title>]` builds `dist/playtest.html`, which opens on that scene. For a playtest artifact, use it as `index.html`, along with everything else in `dist` except `_headers`.
- `npm run dev` starts the game. Press ` (backquote) to nudge things: double-click a prop, then drag it. T moves, R turns and G resizes. Every drop is saved to `src/engine/layout.json`.
- `npm run build` type-checks and builds. On every push to `main`, CI does this and attaches a zip that can be uploaded to itch.io. `public/_headers` lists the sites that may embed the game. When you update the Claude artifact by hand, compare its whole file list with `dist`. A build can rename any of the scripts.

## Publishing

Pushing does not publish. The dreamer publishes by running the Build workflow on `main` from the repository's Actions tab, which deploys to Cloudflare and itch.io. Only start it yourself when asked. A deploy job also passes when its secret is missing, so read its steps before saying that it went out.

## Git

This is a personal project, so work directly on `main`. Commit and push at each logical step.

## Adding things

- **An asset**: search, look at the contact sheet, add it to `assets.manifest.ts`, run `npm run assets`, then check it in the gallery. Many Objaverse models arrive lying down or at a strange size. Fix those with `turn` and `height` in the manifest. To move the pieces of a model separately, name their meshes in `parts`. Sounds come from Freesound and need `ffmpeg`.
- **A dream**: add a folder in `src/dreams/` that exports a `Dream`, then list it in `src/dreams/index.ts`. Each scene opens on its shot. A scene's `begin` runs every time someone enters it, so reset everything there. Give each dream something that ends it, by returning `'leaving'` from its last scene. Return `'returning'` to go back to the scene before. List its sounds in `sounds`, so they load early and show up in the credits.
- **A dream's details**: write them in `BRIEF.md` in the dream's folder. Include the dream in the dreamer's words, which shots are approved, and what they said about the full game.
- **A prop the dreamer may want to move**: add it with `place`, which gives it a name.
- **A prop that gets knocked over**: list it in the scene's `loose`. The wet floor sign in the shop is one.
- **Something the player can do**: add it to `src/engine/actions.ts` with its usual key. Make the scene with `sceneWith`, which takes a list of its actions, and ask about them with `player.take` or `player.isDoing`. A scene that asks about anything else does not compile. Two actions in one scene can't share a key. Walking, leaning and so on come from the scene's `gait`.
- **A pistol**: use `loadPistol` from `src/engine/pistol/pistol.ts`. Its `update` returns what the pistol did that frame, and the dream decides what a shot means. Add `PISTOL_SOUNDS` to the dream's sounds, and `PISTOL_ACTIONS` to the scene's actions.
- **A sound that repeats**: cut it with `seconds` and `isLoop` in the manifest, which hides the join.

Only use CC0 and CC-BY assets. Avoid models of characters and brands that belong to someone else. Freesound sometimes refuses searches, so leave gaps between them. Objaverse downloads come from Hugging Face, which limits anonymous requests, so the environment needs a Hugging Face token.

## Code

- Use an existing library before writing your own. Rapier does the physics, for example.
- Work out what goes where in pure functions, and keep loading, drawing and input in a thin outer layer.
- Branch with `match(...).exhaustive()` from `ts-pattern`.
- Let the compiler catch mistakes. Asset names are typed, so a misspelled one does not build.
- Going from one scene to the next must be instant, so do slow work in `load`. The first two scenes load before the player can move, and the rest load while they play. Call `rest` between the steps of slow work, or the game stutters. The loading screen comes back if the player gets ahead.
- Scenes that share objects must load together. Set `isShared` on their dream.
- Draw small props only near the player when the ground repeats. Every copy of the block draws them again.
- When something is tedious, build a tool for it and add it to the commands above.
