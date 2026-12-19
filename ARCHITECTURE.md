# Architecture

## Parts

Each folder may only use the ones listed for it. A test checks this.

| Folder | What it does | May use |
|---|---|---|
| `app` | Page, keyboard, game loop, resolution | all |
| `workers` | Start the threads; no logic of their own | `content`, `world`, `render` |
| `render` | Rays, characters, pixels and sharing work between threads | `core`, `content`, `world` |
| `world` | Chunks, terrain, loading and edits | `core`, `content` |
| `content` | Materials, blocks and models | `core` |
| `core` | Shared sizes and repeatable randomness | nothing |

Only `app` and `workers` touch the browser. Everything else is tested and measured in Node.

## One image, from start to end

1. **Between images**, the main thread moves the camera, shows the terrain that is ready and applies edits.
2. **During the image**, the drawing threads share out bands of 4 rows: first all the rays, then all the pixels.
3. The main thread copies the result to the page.

## Rules that must not be broken

1. **The visible world only changes between images**, and only from the main thread, through `World.update` and `World.setBlock`.
2. **A terrain thread only writes to the slots it was given**, which are not visible yet.
3. **Terrain depends only on the seed and the position**, never on the order it is created in. No `Math.random`.
4. **`Tracer.trace`, `rayShader.ts` and `draw.ts` do not create objects.** They run tens of thousands of times per image.
5. **Memory is reserved at the start.** Playing for a long time does not increase it, except for the player's edits.
6. **Block numbers can change between versions.** Saved games must use names.

## Why it is fast

- **Big jumps.** A ray crosses an empty 32 m chunk or an empty 4 m group in a single step.
- **Detail only where there is some.** A block can hold 8×8×8 voxels; they are only checked if the ray enters it.
- **Trees made of blocks.** Each metre of a tree is a detailed block. They load and change like any other, and cross chunks without special code.
- **Shared memory.** Threads read the same world without copying it.
- **Adaptive resolution.** If the frame rate drops, so does the number of characters.

## Why it looks smooth

- **Edges:** only characters on a visible edge send up to 8 more rays, one per square of 3×3 pixels. `?smooth=0` turns it off.
- **Flicker:** each patch of texture covers several characters, so a small step does not change it. Patches grow with distance.
- **No rings:** each patch moves to the next size at its own moment, and brightness blends gradually.
- **Less contrast far away** between a character and its background, so there are no stripes.

The values are at the top of `render/rayShader.ts` and `render/draw.ts`. After changing them, look at the result with `node bench/picture.ts out.png` and measure flicker with `npm run flicker`.

## Budget

Measured on 19 December 2026 with `npm run bench`: 240×80 characters, 192 m view distance. This was a powerful PC with other programs open; a modest one will take longer.

| Drawing threads | Plain edges | Smooth edges |
|---|---|---|
| 3 | 9-11 ms | 15-18 ms |
| 8 | 8-11 ms | 9-11 ms |

Characters that change from one image to the next (`npm run flicker`): 15 % walking and 23 % turning.

- Creating a column of terrain: 0.5 ms.
- World memory: 58 MB.

**Before accepting a new feature**, measure again. If the image takes 10 % longer, it has to be worth it.

## How to add things

| To add | Where |
|---|---|
| A material | An entry in `content/materials.ts` |
| A cubic block | The material, and its name in `CUBES`, in `content/content.ts` |
| A detailed object | A function like `growTree`, and `addStructure` |
| Terrain changes | `world/generator.ts` |
| Light, sky or time of day | Fields of `View` in `render/frame.ts`, used in `render/rayShader.ts` |

## Known limits

- The world is 128 m high.
- There are no transparent blocks or cast shadows.
- Edits are remembered while the game is open, but not saved to disk yet.
- It needs `SharedArrayBuffer`: the page must be served with the two headers in `vite.config.ts`.
- Starting takes a few tenths of a second while the trees are created.
