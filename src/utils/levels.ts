export interface SavedLevel {
  name: string;
  width: number;
  height: number;
  tiles: number[][];
  rotations?: number[][];
  flipX?: boolean[][];
  flipY?: boolean[][];
  collisions?: boolean[][];
  enemies?: SavedEnemy[];
  spawn?: { x: number; y: number };
  lantern?: { x: number; y: number };
  cages?: { x: number; y: number }[];
}

export interface SavedEnemy {
  type: 'mouse' | 'fly' | 'spider';
  x: number;
  y: number;
}

const LEVELS_STORAGE_KEY = 'anton-adventure-levels-v2';
const ACTIVE_LEVEL_STORAGE_KEY = 'anton-adventure-active-level-v2';
const LEVELS_CHANGED_EVENT = 'anton-adventure-levels-changed';
const COMPLETED_LEVELS_STORAGE_KEY = 'anton-adventure-completed-levels';
const SECRET_PROGRESS_STORAGE_KEY = 'anton-adventure-secret-progress-v1';

interface SharedLevelData {
  levels: SavedLevel[];
  activeLevelName: string | null;
}

let levelCache: SavedLevel[] = [];
let activeLevelNameCache = localStorage.getItem(ACTIVE_LEVEL_STORAGE_KEY);
let synchronizationStarted = false;

function isSavedEnemy(enemy: unknown): enemy is SavedEnemy {
  if (typeof enemy !== 'object' || enemy === null || !('type' in enemy)) {
    return false;
  }

  return (
    (enemy.type === 'mouse' ||
      enemy.type === 'fly' ||
      enemy.type === 'spider') &&
    'x' in enemy &&
    typeof enemy.x === 'number' &&
    Number.isFinite(enemy.x) &&
    'y' in enemy &&
    typeof enemy.y === 'number' &&
    Number.isFinite(enemy.y)
  );
}

function isSavedPosition(position: unknown): position is {
  x: number;
  y: number;
} {
  return (
    typeof position === 'object' &&
    position !== null &&
    'x' in position &&
    typeof position.x === 'number' &&
    Number.isFinite(position.x) &&
    'y' in position &&
    typeof position.y === 'number' &&
    Number.isFinite(position.y)
  );
}

function isSavedLevel(level: unknown): level is SavedLevel {
  return (
    typeof level === 'object' &&
    level !== null &&
    'name' in level &&
    typeof level.name === 'string' &&
    'width' in level &&
    typeof level.width === 'number' &&
    'height' in level &&
    typeof level.height === 'number' &&
    'tiles' in level &&
    Array.isArray(level.tiles) &&
    level.tiles.length === level.height &&
    level.tiles.every(
      (row: unknown) =>
        Array.isArray(row) &&
        row.length === level.width &&
        row.every((tile: unknown) => Number.isInteger(tile)),
    ) &&
    (!('rotations' in level) ||
      level.rotations === undefined ||
      (Array.isArray(level.rotations) &&
        level.rotations.length === level.height &&
        level.rotations.every(
          (row: unknown) =>
            Array.isArray(row) &&
            row.length === level.width &&
            row.every((rotation: unknown) => typeof rotation === 'number'),
        ))) &&
    ['flipX', 'flipY', 'collisions'].every((key) => {
      if (!(key in level) || level[key as keyof typeof level] === undefined) {
        return true;
      }

      const grid = level[key as keyof typeof level];
      return (
        Array.isArray(grid) &&
        grid.length === level.height &&
        grid.every(
          (row: unknown) =>
            Array.isArray(row) &&
            row.length === level.width &&
            row.every((value: unknown) => typeof value === 'boolean'),
        )
      );
    }) &&
    (!('enemies' in level) ||
      level.enemies === undefined ||
      (Array.isArray(level.enemies) && level.enemies.every(isSavedEnemy))) &&
    (!('spawn' in level) ||
      level.spawn === undefined ||
      (typeof level.spawn === 'object' &&
        level.spawn !== null &&
        'x' in level.spawn &&
        typeof level.spawn.x === 'number' &&
        Number.isFinite(level.spawn.x) &&
        'y' in level.spawn &&
        typeof level.spawn.y === 'number' &&
        Number.isFinite(level.spawn.y))) &&
    (!('lantern' in level) ||
      level.lantern === undefined ||
      (typeof level.lantern === 'object' &&
        level.lantern !== null &&
        'x' in level.lantern &&
        typeof level.lantern.x === 'number' &&
        Number.isFinite(level.lantern.x) &&
        'y' in level.lantern &&
        typeof level.lantern.y === 'number' &&
        Number.isFinite(level.lantern.y))) &&
    (!('cages' in level) ||
      level.cages === undefined ||
      (Array.isArray(level.cages) && level.cages.every(isSavedPosition)))
  );
}

function readLevels(): SavedLevel[] {
  const storedLevels = localStorage.getItem(LEVELS_STORAGE_KEY);
  if (!storedLevels) {
    return [];
  }

  const levels: unknown = JSON.parse(storedLevels);
  if (!Array.isArray(levels) || !levels.every(isSavedLevel)) {
    throw new Error('Die gespeicherten Level-Daten sind ungueltig.');
  }

  return levels;
}

export function getSavedLevels(): SavedLevel[] {
  return levelCache.length > 0 ? levelCache : readLevels();
}

export function getActiveLevelName(): string | null {
  return activeLevelNameCache ?? localStorage.getItem(ACTIVE_LEVEL_STORAGE_KEY);
}

export function getActiveLevel(): SavedLevel | null {
  const activeLevelName = getActiveLevelName();
  const levels = getSavedLevels();
  if (activeLevelName) {
    const activeLevel = levels.find((level) => level.name === activeLevelName);
    if (activeLevel) {
      return activeLevel;
    }
  }

  return (
    levels.find((level) => level.name.toLowerCase() === 'tutorial') ??
    levels.find((level) => level.name.toLowerCase() === 'level1') ??
    levels[0] ??
    null
  );
}

function normalizeLevelName(name: string): number | null {
  if (name.trim().toLowerCase() === 'tutorial') {
    return 0;
  }

  const match = /^level\s*-?[_ ]?(\d+)$/i.exec(name.trim());
  return match ? Number(match[1]) : null;
}

export function getNextLevel(currentName: string): SavedLevel | null {
  const levels = getSavedLevels();
  const currentNumber = normalizeLevelName(currentName);

  if (currentNumber === null) {
    return null;
  }

  const nextNumber = currentNumber + 1;
  return (
    levels.find((level) => normalizeLevelName(level.name) === nextNumber) ??
    null
  );
}

function writeSharedLevelData(): void {
  const data: SharedLevelData = {
    levels: levelCache,
    activeLevelName: activeLevelNameCache,
  };

  if (!import.meta.env.DEV) {
    return;
  }

  void fetch('/api/levels', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).catch(() => {
    // The local cache remains available if the Vite server is unavailable.
  });
}

function applySharedLevelData(data: unknown): void {
  if (
    typeof data !== 'object' ||
    data === null ||
    !('levels' in data) ||
    !Array.isArray(data.levels) ||
    !data.levels.every(isSavedLevel)
  ) {
    throw new Error('Die gemeinsamen Level-Daten sind ungueltig.');
  }

  const activeLevelName =
    'activeLevelName' in data && typeof data.activeLevelName === 'string'
      ? data.activeLevelName
      : null;

  levelCache = data.levels;
  activeLevelNameCache =
    activeLevelName &&
    levelCache.some((level) => level.name === activeLevelName)
      ? activeLevelName
      : (levelCache[0]?.name ?? null);

  localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(levelCache));
  if (activeLevelNameCache) {
    localStorage.setItem(ACTIVE_LEVEL_STORAGE_KEY, activeLevelNameCache);
  } else {
    localStorage.removeItem(ACTIVE_LEVEL_STORAGE_KEY);
  }

  window.dispatchEvent(new CustomEvent(LEVELS_CHANGED_EVENT));
}

export async function initializeLevels(): Promise<void> {
  if (levelCache.length === 0) {
    try {
      levelCache = readLevels();
    } catch {
      levelCache = [];
    }
  }

  if (import.meta.env.DEV) {
    try {
      const response = await fetch('/api/levels', {
        cache: 'no-store',
      });

      if (response.ok) {
        applySharedLevelData(await response.json());
      } else if (levelCache.length > 0) {
        writeSharedLevelData();
      }
    } catch {
      // Keep the browser's local cache until the shared server is reachable.
    }
  } else {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}saved-levels.json`, {
        cache: 'no-store',
      });
      if (response.ok) {
        applySharedLevelData(await response.json());
      }
    } catch {
      // Keep the browser's local cache when the static level file is unavailable.
    }
  }

  if (import.meta.env.DEV && !synchronizationStarted) {
    synchronizationStarted = true;
    window.setInterval(() => {
      void fetch('/api/levels', { cache: 'no-store' })
        .then(async (response) =>
          response.ok ? applySharedLevelData(await response.json()) : null,
        )
        .catch(() => undefined);
    }, 2000);
  }
}

export function saveLevel(level: SavedLevel): void {
  const existingIndex = levelCache.findIndex(
    (savedLevel) => savedLevel.name === level.name,
  );

  if (existingIndex === -1) {
    levelCache.push(level);
  } else {
    levelCache[existingIndex] = level;
  }

  activeLevelNameCache = level.name;
  localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(levelCache));
  localStorage.setItem(ACTIVE_LEVEL_STORAGE_KEY, level.name);
  writeSharedLevelData();
}

export function selectLevel(name: string): void {
  if (!levelCache.some((level) => level.name === name)) {
    throw new Error(`Das Level "${name}" wurde nicht gefunden.`);
  }

  activeLevelNameCache = name;
  localStorage.setItem(ACTIVE_LEVEL_STORAGE_KEY, name);
  writeSharedLevelData();
}

export function getCompletedLevelNames(): Set<string> {
  const storedNames = localStorage.getItem(COMPLETED_LEVELS_STORAGE_KEY);
  if (!storedNames) {
    return new Set();
  }

  try {
    const names: unknown = JSON.parse(storedNames);
    return new Set(
      Array.isArray(names)
        ? names.filter((name): name is string => typeof name === 'string')
        : [],
    );
  } catch {
    return new Set();
  }
}

export function markLevelCompleted(name: string): void {
  const completedNames = getCompletedLevelNames();
  completedNames.add(name);
  localStorage.setItem(
    COMPLETED_LEVELS_STORAGE_KEY,
    JSON.stringify([...completedNames]),
  );
}

export function getCollectedSecretCoordinates(levelName: string): Set<string> {
  const storedProgress = localStorage.getItem(SECRET_PROGRESS_STORAGE_KEY);
  if (!storedProgress) {
    return new Set();
  }

  try {
    const progress: unknown = JSON.parse(storedProgress);
    if (
      typeof progress !== 'object' ||
      progress === null ||
      !(levelName in progress) ||
      !Array.isArray((progress as Record<string, unknown>)[levelName])
    ) {
      return new Set();
    }

    const coordinates = (progress as Record<string, unknown[]>)[levelName];
    return new Set(
      coordinates.filter(
        (coordinate): coordinate is string => typeof coordinate === 'string',
      ),
    );
  } catch {
    return new Set();
  }
}

export function markSecretCollected(
  levelName: string,
  x: number,
  y: number,
): void {
  const storedProgress = localStorage.getItem(SECRET_PROGRESS_STORAGE_KEY);
  let progress: Record<string, unknown> = {};

  try {
    const parsedProgress: unknown = storedProgress
      ? JSON.parse(storedProgress)
      : {};
    if (typeof parsedProgress === 'object' && parsedProgress !== null) {
      progress = parsedProgress as Record<string, unknown>;
    }
  } catch {
    progress = {};
  }

  const coordinates = getCollectedSecretCoordinates(levelName);
  coordinates.add(`${String(x)}:${String(y)}`);
  progress[levelName] = [...coordinates];
  localStorage.setItem(SECRET_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
}

export function hasCollectedAllSecrets(level: SavedLevel): boolean {
  let secretCount = 0;
  let collectedCount = 0;
  const collected = getCollectedSecretCoordinates(level.name);

  for (let y = 0; y < level.height; y += 1) {
    for (let x = 0; x < level.width; x += 1) {
      if (level.tiles[y][x] === 316) {
        secretCount += 1;
        if (collected.has(`${String(x)}:${String(y)}`)) {
          collectedCount += 1;
        }
      }
    }
  }

  return secretCount > 0 && collectedCount === secretCount;
}

export function hasCollectedAllGameSecrets(): boolean {
  return getSavedLevels().every((level) => {
    const secretCount = level.tiles
      .flat()
      .filter((tile) => tile === 316).length;
    return secretCount === 0 || hasCollectedAllSecrets(level);
  });
}

export function deleteLevel(name: string): void {
  levelCache = levelCache.filter((level) => level.name !== name);
  localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(levelCache));

  if (activeLevelNameCache === name) {
    if (levelCache.length > 0) {
      activeLevelNameCache = levelCache[0].name;
      localStorage.setItem(ACTIVE_LEVEL_STORAGE_KEY, activeLevelNameCache);
    } else {
      activeLevelNameCache = null;
      localStorage.removeItem(ACTIVE_LEVEL_STORAGE_KEY);
    }
  }
  writeSharedLevelData();
}

export function validateLevelDimensions(
  level: SavedLevel,
  _width: number,
  _height: number,
): void {
  if (
    !Number.isInteger(level.width) ||
    level.width < 1 ||
    !Number.isInteger(level.height) ||
    level.height < 1
  ) {
    throw new Error('Das Level hat ungueltige Abmessungen.');
  }
  if (
    level.tiles.length !== level.height ||
    level.tiles.some((row) => row.length !== level.width)
  ) {
    throw new Error('Die gespeicherten Kacheln passen nicht zur Levelgroesse.');
  }
}
