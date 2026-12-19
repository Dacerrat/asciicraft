# AsciiCraft

A first-person block world drawn with text characters and computed entirely on the CPU. No WebGL.

![A forest drawn with characters](docs/screenshot.png)

This is an early version: you can fly around an endless generated forest. Walking, breaking and placing blocks, and saving are not there yet.

## Run it

Needs Node 24 or later.

    npm install
    npm run dev      # opens on http://localhost:5200

Click to look around. WASD moves, Space and Shift go up and down, E goes faster, F3 shows statistics.

## Other commands

    npm test         # tests
    npm run check    # types
    npm run bench    # measures speed
    npm run flicker  # measures how much the image flickers while moving
    npm run build    # final version in dist/

## Options

Add them to the address, for example `http://localhost:5200/?threads=3&radius=4`:

| Option | What it changes |
|---|---|
| `seed` | The world |
| `radius` | View distance, in chunks of 32 m (2 to 14) |
| `threads` | Threads that draw |
| `generators` | Threads that create terrain |
| `cols` | Fixed width in characters; adapts by itself if left out |
| `fps` | Frame rate it tries to keep |
| `smooth` | `0` turns off smooth edges, which is faster |
| `fov` | Field of view in degrees |

## How it works

See [ARCHITECTURE.md](ARCHITECTURE.md).

This first version was written with the help of AI (Claude Code).

## License

[MIT](LICENSE)
