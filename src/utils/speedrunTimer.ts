const SPEEDRUN_ELAPSED_KEY = 'anton-adventure-speedrun-elapsed-ms';
const SPEEDRUN_STARTED_AT_KEY = 'anton-adventure-speedrun-started-at';
const SPEEDRUN_STATE_KEY = 'anton-adventure-speedrun-state';
const SPEEDRUN_FINISHED_KEY = 'anton-adventure-speedrun-ms';
const SPEEDRUN_MODE_UNLOCKED_KEY = 'anton-adventure-speedrun-unlocked';
const SPEEDRUN_MODE_ACTIVE_KEY = 'anton-adventure-speedrun-active';
const SPEEDRUN_LEVEL_KEY = 'anton-adventure-speedrun-current-level';
const SPEEDRUN_LEVEL_STARTED_AT_KEY =
  'anton-adventure-speedrun-level-started-at';
const SPEEDRUN_LEVEL_ELAPSED_KEY = 'anton-adventure-speedrun-level-elapsed-ms';
const SPEEDRUN_SPLITS_KEY = 'anton-adventure-speedrun-splits';

type SpeedrunState = 'running' | 'paused' | 'finished';

function getState(): SpeedrunState | null {
  const state = localStorage.getItem(SPEEDRUN_STATE_KEY);
  return state === 'running' || state === 'paused' || state === 'finished'
    ? state
    : null;
}

function getElapsedMilliseconds(): number {
  const elapsed = Number(localStorage.getItem(SPEEDRUN_ELAPSED_KEY));
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : 0;
}

export function startSpeedrunTimer(): void {
  localStorage.setItem(SPEEDRUN_ELAPSED_KEY, '0');
  localStorage.setItem(SPEEDRUN_STARTED_AT_KEY, String(Date.now()));
  localStorage.setItem(SPEEDRUN_STATE_KEY, 'running');
  localStorage.setItem(SPEEDRUN_MODE_ACTIVE_KEY, 'false');
  localStorage.removeItem(SPEEDRUN_FINISHED_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_STARTED_AT_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_ELAPSED_KEY);
}

export function startSpeedrunMode(): void {
  if (localStorage.getItem(SPEEDRUN_MODE_UNLOCKED_KEY) !== 'true') {
    return;
  }

  startSpeedrunTimer();
  localStorage.setItem(SPEEDRUN_MODE_ACTIVE_KEY, 'true');
}

export function unlockSpeedrunMode(): void {
  localStorage.setItem(SPEEDRUN_MODE_UNLOCKED_KEY, 'true');
}

export function isSpeedrunModeUnlocked(): boolean {
  return (
    localStorage.getItem(SPEEDRUN_MODE_UNLOCKED_KEY) === 'true' ||
    getFinishedSpeedrunTime() !== null
  );
}

export function isSpeedrunModeActive(): boolean {
  return localStorage.getItem(SPEEDRUN_MODE_ACTIVE_KEY) === 'true';
}

export function abandonSpeedrun(): void {
  if (!isSpeedrunModeActive()) {
    return;
  }

  localStorage.setItem(SPEEDRUN_MODE_ACTIVE_KEY, 'false');
  localStorage.removeItem(SPEEDRUN_ELAPSED_KEY);
  localStorage.removeItem(SPEEDRUN_STARTED_AT_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_STARTED_AT_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_ELAPSED_KEY);
  localStorage.removeItem(SPEEDRUN_FINISHED_KEY);
  localStorage.setItem(SPEEDRUN_STATE_KEY, 'paused');
}

export function getRunningSpeedrunTime(): number | null {
  if (!isSpeedrunModeActive()) {
    return null;
  }

  let elapsed = getElapsedMilliseconds();
  if (getState() === 'running') {
    const startedAt = Number(localStorage.getItem(SPEEDRUN_STARTED_AT_KEY));
    if (Number.isFinite(startedAt)) {
      elapsed += Math.max(0, Date.now() - startedAt);
    }
  }
  return elapsed;
}

export function initializeTutorialSpeedrunTimer(): void {
  const state = getState();
  if (state === null || state === 'finished') {
    startSpeedrunTimer();
  } else if (state === 'paused') {
    resumeSpeedrunTimer();
  }
}

export function resumeSpeedrunTimer(): void {
  if (getState() === 'finished') {
    return;
  }
  if (getState() !== 'paused' && getState() !== 'running') {
    return;
  }

  const startedAt = Number(localStorage.getItem(SPEEDRUN_STARTED_AT_KEY));
  if (getState() === 'running' && Number.isFinite(startedAt)) {
    return;
  }

  localStorage.setItem(SPEEDRUN_STARTED_AT_KEY, String(Date.now()));
  localStorage.setItem(SPEEDRUN_STATE_KEY, 'running');
}

export function pauseSpeedrunTimer(): void {
  if (getState() !== 'running') {
    return;
  }

  const startedAt = Number(localStorage.getItem(SPEEDRUN_STARTED_AT_KEY));
  if (!Number.isFinite(startedAt)) {
    return;
  }

  const elapsed =
    getElapsedMilliseconds() + Math.max(0, Date.now() - startedAt);
  localStorage.setItem(SPEEDRUN_ELAPSED_KEY, String(elapsed));
  localStorage.removeItem(SPEEDRUN_STARTED_AT_KEY);
  localStorage.setItem(SPEEDRUN_STATE_KEY, 'paused');
  pauseSpeedrunLevelTimer();
}

export function finishSpeedrunTimer(): number | null {
  if (getState() === 'finished') {
    const finished = Number(localStorage.getItem(SPEEDRUN_FINISHED_KEY));
    return Number.isFinite(finished) && finished >= 0 ? finished : null;
  }

  const state = getState();
  if (state !== 'running' && state !== 'paused') {
    return null;
  }

  let elapsed = getElapsedMilliseconds();
  if (state === 'running') {
    const startedAt = Number(localStorage.getItem(SPEEDRUN_STARTED_AT_KEY));
    if (Number.isFinite(startedAt)) {
      elapsed += Math.max(0, Date.now() - startedAt);
    }
  }

  localStorage.setItem(SPEEDRUN_FINISHED_KEY, String(elapsed));
  localStorage.setItem(SPEEDRUN_ELAPSED_KEY, String(elapsed));
  localStorage.removeItem(SPEEDRUN_STARTED_AT_KEY);
  localStorage.setItem(SPEEDRUN_STATE_KEY, 'finished');
  if (isSpeedrunModeActive()) {
    const levelName = localStorage.getItem(SPEEDRUN_LEVEL_KEY);
    if (levelName) {
      finishSpeedrunLevel(levelName);
    }
    localStorage.setItem(SPEEDRUN_MODE_UNLOCKED_KEY, 'true');
    localStorage.setItem(SPEEDRUN_MODE_ACTIVE_KEY, 'false');
  }
  return elapsed;
}

export function getFinishedSpeedrunTime(): number | null {
  if (getState() !== 'finished') {
    return null;
  }

  const finished = Number(localStorage.getItem(SPEEDRUN_FINISHED_KEY));
  return Number.isFinite(finished) && finished >= 0 ? finished : null;
}

export function formatSpeedrunTime(milliseconds: number): string {
  const totalCentiseconds = Math.floor(milliseconds / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;
}

export function beginSpeedrunLevel(levelName: string): void {
  if (!isSpeedrunModeActive()) {
    return;
  }

  if (localStorage.getItem(SPEEDRUN_LEVEL_KEY) === levelName) {
    return;
  }

  localStorage.setItem(SPEEDRUN_LEVEL_KEY, levelName);
  localStorage.setItem(SPEEDRUN_LEVEL_ELAPSED_KEY, '0');
  localStorage.setItem(SPEEDRUN_LEVEL_STARTED_AT_KEY, String(Date.now()));
}

export function pauseSpeedrunLevelTimer(): void {
  if (!isSpeedrunModeActive()) {
    return;
  }

  const levelName = localStorage.getItem(SPEEDRUN_LEVEL_KEY);
  const startedAt = Number(localStorage.getItem(SPEEDRUN_LEVEL_STARTED_AT_KEY));
  if (!levelName || !Number.isFinite(startedAt)) {
    return;
  }

  const elapsed =
    getElapsedSpeedrunLevelMilliseconds() + Math.max(0, Date.now() - startedAt);
  localStorage.setItem(SPEEDRUN_LEVEL_ELAPSED_KEY, String(elapsed));
  localStorage.removeItem(SPEEDRUN_LEVEL_STARTED_AT_KEY);
}

export function resumeSpeedrunLevelTimer(): void {
  if (!isSpeedrunModeActive()) {
    return;
  }

  if (localStorage.getItem(SPEEDRUN_LEVEL_STARTED_AT_KEY) !== null) {
    return;
  }

  localStorage.setItem(SPEEDRUN_LEVEL_STARTED_AT_KEY, String(Date.now()));
}

function getElapsedSpeedrunLevelMilliseconds(): number {
  const elapsed = Number(localStorage.getItem(SPEEDRUN_LEVEL_ELAPSED_KEY));
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : 0;
}

export function finishSpeedrunLevel(levelName: string): number {
  if (!isSpeedrunModeActive()) {
    return 0;
  }

  let elapsed = getElapsedSpeedrunLevelMilliseconds();
  if (localStorage.getItem(SPEEDRUN_LEVEL_KEY) === levelName) {
    const startedAt = Number(
      localStorage.getItem(SPEEDRUN_LEVEL_STARTED_AT_KEY),
    );
    if (Number.isFinite(startedAt)) {
      elapsed += Math.max(0, Date.now() - startedAt);
    }
  }

  const splits = getSpeedrunSplits();
  const previousTime = splits[levelName];
  if (previousTime === undefined || elapsed < previousTime) {
    splits[levelName] = elapsed;
  }
  localStorage.setItem(SPEEDRUN_SPLITS_KEY, JSON.stringify(splits));
  localStorage.removeItem(SPEEDRUN_LEVEL_STARTED_AT_KEY);
  localStorage.removeItem(SPEEDRUN_LEVEL_ELAPSED_KEY);
  return elapsed;
}

export function getSpeedrunSplits(): Record<string, number> {
  const stored = localStorage.getItem(SPEEDRUN_SPLITS_KEY);
  if (!stored) {
    return {};
  }

  try {
    const splits: unknown = JSON.parse(stored);
    if (typeof splits !== 'object' || splits === null) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(splits).filter(
        ([, value]) =>
          typeof value === 'number' && Number.isFinite(value) && value >= 0,
      ),
    );
  } catch {
    return {};
  }
}
