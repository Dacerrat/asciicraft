/**
 * Sizes every module agrees on. Distances are in blocks (1 block = 1 metre).
 * A world is made of columns of chunks; a chunk is made of bricks; a brick is made of blocks.
 * Detailed blocks are made of micro-voxels.
 */
export const CHUNK_BITS = 5;
export const CHUNK = 1 << CHUNK_BITS;
export const CHUNK_MASK = CHUNK - 1;
export const CHUNK_VOLUME = CHUNK ** 3;

/** Bricks let rays jump over empty space four blocks at a time. */
export const BRICK_BITS = 2;
export const BRICK = 1 << BRICK_BITS;
export const BRICKS = CHUNK / BRICK;
export const BRICKS_PER_CHUNK = BRICKS ** 3;

export const COLUMN_CHUNKS = 4;
export const WORLD_HEIGHT = COLUMN_CHUNKS * CHUNK;

/** Micro-voxels along each side of a detailed block (12.5 cm each). */
export const MICRO = 8;
export const MICRO_VOLUME = MICRO ** 3;

/** Position of a block inside its chunk. Coordinates may be world coordinates. */
export const blockIndex = (x: number, y: number, z: number) =>
  ((y & CHUNK_MASK) << (2 * CHUNK_BITS)) | ((z & CHUNK_MASK) << CHUNK_BITS) | (x & CHUNK_MASK);

/** Position of a block's brick inside its chunk. Coordinates may be world coordinates. */
export const brickIndex = (x: number, y: number, z: number) =>
  (((y & CHUNK_MASK) >> BRICK_BITS) * BRICKS + ((z & CHUNK_MASK) >> BRICK_BITS)) * BRICKS + ((x & CHUNK_MASK) >> BRICK_BITS);
