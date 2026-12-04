# Block Tower

**Status: Finished (v1.1, December 2026).** Playable on desktop and phones, installable, plays offline.

A stacking game with real physics. A crane swings toy blocks back and forth over a little wooden table. Drop each one at the right moment and build the tallest tower you can, but the blocks wobble, slide and tip. A block that falls off the table costs a heart.

**Play:** https://zach-shirley.github.io/block-tower/

![Block Tower: a tall wobbly tower of coloured toy blocks under a swinging crane](docs/screenshot.png)

## How to play

- The crane swings a block back and forth. Tap the screen, click, or press Space or ↓ to drop it.
- R, ↑ or the ⟳ button turns the block on its side before you drop it.
- The blocks come in six shapes: plank, brick, cube, pillar, slab and crate. The NEXT box shows what's coming.
- Blocks are real physics: stack them so they balance. A block that falls off the table costs a heart ♥.
- Your score is the best height the tower reached. Blocks have to settle before they count.
- Easy has a wide table, a slow crane and grippy blocks, with 4 hearts. Hard has a narrow table, a fast crane and slippery blocks. Each difficulty keeps its own best height.
- Esc or P pauses. Enter builds again from the end screen.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5601
npm test
npm run build      # base "/"
BASE_PATH=/play/block-tower/ npm run build   # or: npx vite build --base=/play/block-tower/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas.

- `src/physics.ts` is a small rigid-box physics engine written for this game:
  - box-against-box collision with contact clipping;
  - an iterative impulse solver with friction and warm starting, so stacks rest steadily instead of jittering;
  - landing impacts are reported for the sound effects.
- `src/game.ts` holds the rules: the swinging crane (a little faster as the tower grows), shapes, dropping and turning, lost blocks and hearts, and the tower height. Height only counts blocks that have settled on the tower.
- The view follows the crane up. The sky turns from day to sunset to a starry night as the tower climbs, with marks every metre and a dashed line at your best.

All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): a light original pizzicato and glockenspiel tune, plus wooden knocks that get louder with harder landings. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/block-tower/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (12 tests):
  - physics: a box comes to rest on the ground; a stack of 8 boxes stands still for 20 seconds; a plank hanging too far over an edge tips off while a balanced one stays; a box dropped on its corner falls flat;
  - game: the crane swings over the table and needs a moment between drops; blocks dropped in the middle stack up; a block dropped past the edge costs a heart; losing every heart ends the game; turning a block; a careful bot builds a tower over 4 m on every difficulty; a block only counts once it has landed and rested, and edge drops that never land set no record; turning works during the gap after a drop.
- Headless Chromium (Playwright):
  - how-to, menu and play at 1280×720, 390×844 and 844×390;
  - real taps, clicks and keys to drop and turn blocks;
  - a 14-block tower;
  - pause;
  - game over, with Enter to build again;
  - the service worker registers;
  - no console errors.
- A Haiku play-test agent played the live v1.0 with real keys, clicks and taps at 3 sizes, with no console errors. Fixed in v1.1 from its findings:
  - a block counted for the best height the moment it left the crane, so drops that fell off the table could still set a record; blocks now have to rest for a moment first;
  - Space after pausing pressed the focused Resume button and unpaused the game;
  - turning was ignored during the short gap after each drop;
  - heights now show the same two decimals everywhere.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- A collapse that sends several blocks off the table costs a heart for each one.
- One endless mode per difficulty. Best heights are stored per device (localStorage).
- The physics is tuned for small towers of a few dozen blocks; very tall piles get slower to simulate.

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Stacking towers with physics is a familiar genre. This game's own pieces are the toy-block look, the swinging crane, the six shapes with turning, the sky that turns to night as you climb, and the hand-written physics engine.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system.
- The physics follows the well-known sequential-impulse approach used by small open 2D engines; the code here is written from scratch.

## License

All rights reserved; source is public to read.
