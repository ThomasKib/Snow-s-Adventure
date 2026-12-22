export const TILESET_NAME = '0x72-industrial-tileset-32px-extruded';

export const TILEMAP_LAYER = {
  BACKGROUND: 'Background',
  GROUND: 'Ground',
  FOREGROUND: 'Foreground',
  OBJECTS: 'Objects',
} as const;

export const TILEMAP_OBJECT = {
  FLY_ENEMY: 'Fly Enemy',
  MOUSE_ENEMY: 'Mouse Enemy',
  SPAWN_POINT: 'Spawn Point',
} as const;

export const TILE = {
  BOX: 6,
  CHAIN: 23,
  CHAIN_END: 55,
  LANTERN: 317,
  UNLOCK: 310,
  SECRET: 316,
  SPIKE: 77,
} as const;
