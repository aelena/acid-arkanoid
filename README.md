# BRICKMAS.EXE — Christmas Acid Edition

> 1986 called. Reality is no longer supported.

A five-minute brick breaker that starts as a faithful-feeling 8-bit home-computer game and slowly loses its mind: attribute clash, copper bars, acid basslines, a crashed mid-90s desktop, pixel aliens, total corruption and, finally, a Christmas that refuses to be closed.

**▶ Play it: <https://aelena.github.io/acid-arkanoid/>**

![A tour through all eight stages](docs/tour.gif)

Vanilla HTML, CSS and JavaScript. No build step, no frameworks, no image, font or audio files: every pixel is drawn on a Canvas 2D context and every sound is synthesised live with the Web Audio API. The whole game is about 90 KB of unminified source.

There is also a longer [trailer video](https://aelena.github.io/acid-arkanoid/docs/trailer.webm) (WebM, about a minute).

## The five-minute arc

You never lose control of the bat. Everything around it is another matter.

| Clock | Stage | What happens |
| --- | --- | --- |
| 0:00 | **1986 / Classic** | Chunky 3×3 pixels, an eight-colour palette, an original 8×8-cell bitmap font and a 1-bit beeper. Nothing unusual. |
| 0:45 | **Signal Infection** | Stray colour cells bleed into the screen, the border flickers, bricks start to glow, the beeper finds a groove. First power-ups. |
| 1:15 | **Acid Overdrive** | Copper bars, sine rasters, colour cycling, multiball, and a resonant acid bassline joins a proper kick drum. The surviving bricks start to sway. |
| 2:00 | **Geometry Collapse** | A rotating polygon tunnel; the formation shears itself apart row by row. |
| 2:40 | **Desktop 95** | A four-pane flag made of bricks waves its way around a teal desktop while error dialogs leave trails behind them. Your bat is now a button. |
| 3:20 | **Invaders Detected** | Three squads of individually animated pixel critters march to the beat above destructible bunkers. |
| 4:00 | **Reality Corruption** | Orbiting brick rings, plasma, channel splitting, glitch slices, 148 BPM. |
| 4:35 | **XMAS.EXE** | A brick Christmas tree with ornaments and a star, candy canes, bouncing baubles, snowfall, fairy lights, critters in Santa hats and an original bell melody over the acid. |
| 5:00+ | **Endless Xmas** | Waves keep coming: the tree, a gift box, a spinning snowflake, bauble rings. Each one a little faster. |

Clearing a stage early jumps the clock forward, so good players get there sooner; the clock alone carries everyone else through. Running out of lives costs a quarter of your score, never the run.

| | | |
| --- | --- | --- |
| ![Classic](docs/stage-0-classic.png) | ![Signal Infection](docs/stage-1-infection.png) | ![Acid Overdrive](docs/stage-2-acid.png) |
| ![Geometry Collapse](docs/stage-3-geometry.png) | ![Desktop 95](docs/stage-4-desktop.png) | ![Invaders Detected](docs/stage-5-invaders.png) |
| ![Reality Corruption](docs/stage-6-corruption.png) | ![XMAS.EXE](docs/stage-7-xmas.png) | ![Title screen](docs/title.png) |

## How to play

| Input | Action |
| --- | --- |
| Mouse / touch drag | Move the bat (absolute position, no lag) |
| ← → or A / D | Move the bat |
| Space / Enter / tap | Start, launch the ball |
| P or Esc | Pause |
| M | Sound on / off |
| F | Fullscreen |
| R | Back to the title screen |

**Scoring.** Every brick you break within 1.8 seconds of the last one extends your combo; every four hits raise the multiplier, up to ×8. Brick hits climb a pentatonic scale tuned to the soundtrack, so a long combo plays a rising riff. Silver bricks take two hits.

**Power-ups** fall from broken bricks from the second stage on:

| Capsule | Effect |
| --- | --- |
| **M** | Multiball (up to five balls) |
| **W** | Wide bat for 16 seconds |
| **S** | Slow motion for 8 seconds |
| **F** | Fireball: punches straight through bricks for 7 seconds |
| **L** | Extra life |

Lone critters drift across the later stages; shoot one down for a guaranteed capsule. The window furniture around the game is not entirely decorative either.

**Reduced effects** (checkbox under the game, on by default if your system asks for reduced motion) removes feedback trails, particles, screen shake, glitches and border flicker while keeping all gameplay movement. The game contains flashing patterns in its normal mode.

## Run it locally

ES modules need HTTP, so open it through any static server rather than `file://`:

```sh
node tools/serve.mjs        # http://localhost:8000
# or
python -m http.server 8000
```

Useful URL parameters: `?demo=1` (autopilot), `&stage=0..7`, `&seed=1234`, `&mute=1`, `&fx=0` (reduced effects).

## Deploy to GitHub Pages

The repository root is the site. In **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`. All paths are relative, so it works from a project sub-path, and `.nojekyll` is included.

## Tests

The game has no runtime dependencies. The dev dependencies exist only for the browser tests and for regenerating the media in this README.

```sh
npm install && npx playwright install chromium
npm test              # physics and whole-game simulations in Node (no browser)
npm run test:browser  # real keyboard, mouse and touch input in headless Chromium
npm run media         # regenerate docs/ screenshots, tour.gif and trailer.webm
```

The unit tests run complete six-minute games headlessly with a seeded autopilot, and check, among other things, that a ball at top speed never tunnels through the bat, that moving formations stay in the playfield, and that time alone carries a player who never touches the controls through all eight stages. The browser test serves the game from a sub-path like GitHub Pages does and fails on any console error or external network request.

## How it is built

| File | Role |
| --- | --- |
| `js/core.js` | All game rules and simulation at a fixed 120 Hz. No DOM, canvas or audio, which is what lets Node run it in tests. |
| `js/physics.js` | Circle-versus-rectangle collision with sub-stepping, bat deflection, speed normalisation. |
| `js/assets.js` | Timeline, brick formations, pixel-art masks, seeded RNG. Pure data. |
| `js/render.js` | Canvas renderer: half-resolution feedback buffer for backgrounds, crisp gameplay layer, post effects, pixel-font HUD. Drops its costliest passes automatically on slow machines. |
| `js/audio.js` | One 16-step sequencer for the whole game, on its own look-ahead clock. Stages switch layers on bar lines with a fill, so the music never restarts. Kick, noise hats, clap, resonant acid bass, FM bells, limiter. |
| `js/font.js` | The original 5×7 bitmap font and sprite-mask drawing. |
| `js/main.js` | Input, frame loop, and wiring of game events to sound and visuals. |

## Credits and homage

This is an original game in the bat-and-ball tradition, written as an affectionate nod to 8-bit home computers, the demoscene, mid-90s desktops and coin-op alien shooters. All code, graphics, typography and music here are original and procedurally generated; nothing is taken from any existing game or operating system, and no affiliation with any of them is implied.
