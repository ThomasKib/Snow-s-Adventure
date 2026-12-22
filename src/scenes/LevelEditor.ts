import Phaser from 'phaser';

import {
  KEY,
  TILE,
  TILEMAP_LAYER,
  TILEMAP_OBJECT,
  TILESET_NAME,
} from '../constants';
import type { SavedEnemy, SavedLevel } from '../utils/levels';
import {
  deleteLevel,
  getActiveLevel,
  getActiveLevelName,
  getSavedLevels,
  saveLevel,
  selectLevel,
  validateLevelDimensions,
} from '../utils/levels';

const PALETTE_COLUMNS = 8;
const PALETTE_CELL_SIZE = 38;
const SPIDER_START_POSITIONS = [{ x: 80, y: 64 }];
const LEVEL_BACKGROUND_COLOR = 0x1d212d;

type EditorTool =
  | 'tile'
  | 'rotate'
  | 'spawn'
  | 'lantern'
  | 'cage'
  | SavedEnemy['type'];
type RectangleEditorTool = 'rectangle';
type ActiveEditorTool = EditorTool | RectangleEditorTool;

interface TileTransform {
  index: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export class LevelEditor extends Phaser.Scene {
  private map!: Phaser.Tilemaps.Tilemap;
  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private tileset!: Phaser.Tilemaps.Tileset;
  private templateTransforms: TileTransform[][] = [];
  private levelName = 'Level1';
  private selectedTile: number = TILE.BOX;
  private tool: ActiveEditorTool = 'tile';
  private enemies: SavedEnemy[] = [];
  private enemyMarkers: Phaser.GameObjects.Sprite[] = [];
  private spawn = { x: 160, y: 192 };
  private lantern?: { x: number; y: number };
  private cages: { x: number; y: number }[] = [];
  private spawnMarker?: Phaser.GameObjects.Sprite;
  private lanternMarker?: Phaser.GameObjects.Rectangle;
  private cageMarkers: Phaser.GameObjects.Image[] = [];
  private readonly collidingTileIndexes = new Set<number>();
  private hasUnsavedChanges = false;
  private panel?: HTMLDivElement;
  private editorToggleButton?: HTMLButtonElement;
  private levelSelect!: HTMLSelectElement;
  private tilePalette!: HTMLCanvasElement;
  private selectedTileLabel!: HTMLSpanElement;
  private ignoreWorldInputUntilRelease = false;
  private rotatePointerActive = false;
  private selectionStart?: Phaser.Math.Vector2;
  private selectionEnd?: Phaser.Math.Vector2;
  private selectionAction: 'place' | 'erase' | 'rotate' = 'place';
  private selectionGraphics?: Phaser.GameObjects.Graphics;
  private levelBoundsGraphics?: Phaser.GameObjects.Graphics;
  private cameraDragStart?: Phaser.Math.Vector2;
  private readonly handleEditorKeydown = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() === 'r' && !event.repeat) {
      this.setTool('rotate');
    }
  };
  private readonly handleSharedLevelsChanged = () => {
    this.refreshLevelSelect();
    if (!this.hasUnsavedChanges) {
      const activeLevel = getActiveLevel();
      if (activeLevel) {
        this.loadLevel(activeLevel);
      }
    }
  };
  private readonly blockWorldInput = (event: PointerEvent) => {
    this.ignoreWorldInputUntilRelease = true;
    event.stopPropagation();
  };

  constructor() {
    super(KEY.SCENE.LEVEL_EDITOR);
  }

  create() {
    this.map = this.make.tilemap({ key: KEY.TILEMAP.PLATFORMER });
    const tileset = this.map.addTilesetImage(TILESET_NAME, KEY.IMAGE.TILES);
    if (!tileset) {
      throw new Error(
        'Das Tileset fuer den Level-Editor konnte nicht geladen werden.',
      );
    }
    this.tileset = tileset;
    this.map
      .createLayer(TILEMAP_LAYER.BACKGROUND, this.tileset)
      ?.setVisible(false);
    this.map
      .createLayer(TILEMAP_LAYER.FOREGROUND, this.tileset)
      ?.setVisible(false);
    this.groundLayer = this.map.createLayer(
      TILEMAP_LAYER.GROUND,
      this.tileset,
    ) as Phaser.Tilemaps.TilemapLayer;
    this.groundLayer.setCollisionByProperty({ collides: true });
    this.groundLayer.forEachTile((tile) => {
      if (tile.collides) {
        this.collidingTileIndexes.add(tile.index);
      }
    });
    this.templateTransforms = Array.from({ length: this.map.height }, (_, y) =>
      Array.from({ length: this.map.width }, (_, x) => {
        const tile = this.groundLayer.getTileAt(x, y);
        return {
          index: tile?.index ?? -1,
          rotation: tile?.rotation ?? 0,
          flipX: tile?.flipX ?? false,
          flipY: tile?.flipY ?? false,
        };
      }),
    );
    this.enemies = this.getDefaultEnemies();

    this.cameras.main.setBounds(
      -6400,
      -3200,
      this.map.widthInPixels + 12800,
      this.map.heightInPixels + 6400,
    );
    this.cameras.main.setBackgroundColor('#000000');
    this.levelBoundsGraphics = this.add.graphics().setDepth(-100);
    this.drawLevelBounds();
    this.selectionGraphics = this.add.graphics().setDepth(100);
    this.input.on(
      Phaser.Input.Events.POINTER_DOWN,
      (pointer: Phaser.Input.Pointer) => {
        if (this.ignoreWorldInputUntilRelease || pointer.middleButtonDown()) {
          if (pointer.middleButtonDown()) {
            this.cameraDragStart = pointer.position.clone();
          }
          return;
        }
        if (pointer.rightButtonDown()) {
          const worldPoint = pointer.positionToCamera(
            this.cameras.main,
          ) as Phaser.Math.Vector2;
          this.selectionStart = this.worldToSelectionTile(worldPoint);
          this.selectionEnd = this.selectionStart.clone();
          this.selectionAction = this.tool === 'rotate' ? 'rotate' : 'erase';
          this.drawSelection();
          return;
        }
        if (this.tool === 'rectangle' && pointer.leftButtonDown()) {
          const worldPoint = pointer.positionToCamera(
            this.cameras.main,
          ) as Phaser.Math.Vector2;
          this.selectionStart = this.worldToSelectionTile(worldPoint);
          this.selectionEnd = this.selectionStart.clone();
          this.selectionAction = 'place';
          this.drawSelection();
        }
      },
    );
    this.input.on(
      Phaser.Input.Events.POINTER_UP,
      (pointer: Phaser.Input.Pointer) => {
        this.cameraDragStart = undefined;
        if (
          this.selectionStart &&
          this.selectionEnd &&
          this.selectionAction === 'erase'
        ) {
          const worldPoint = pointer.positionToCamera(
            this.cameras.main,
          ) as Phaser.Math.Vector2;
          this.selectionEnd = this.worldToSelectionTile(worldPoint);
          this.applyEraseSelection();
          return;
        }
        if (
          this.selectionStart &&
          this.selectionEnd &&
          this.selectionAction === 'rotate'
        ) {
          const worldPoint = pointer.positionToCamera(
            this.cameras.main,
          ) as Phaser.Math.Vector2;
          this.selectionEnd = this.worldToSelectionTile(worldPoint);
          this.applyRotateSelection();
          return;
        }
        if (
          this.selectionStart &&
          this.selectionEnd &&
          pointer.leftButtonReleased()
        ) {
          const worldPoint = pointer.positionToCamera(
            this.cameras.main,
          ) as Phaser.Math.Vector2;
          this.selectionEnd = this.worldToSelectionTile(worldPoint);
          this.applySelection();
        }
      },
    );
    this.input.on(
      'wheel',
      (
        _pointer: Phaser.Input.Pointer,
        _gameObjects: unknown[],
        _deltaX: number,
        deltaY: number,
      ) => {
        const zoom = Phaser.Math.Clamp(
          this.cameras.main.zoom * (deltaY > 0 ? 0.9 : 1.1),
          0.25,
          2,
        );
        this.cameras.main.setZoom(zoom);
        this.updateCameraBounds();
      },
    );
    this.createEditorUI();

    const initialLevelName = getActiveLevelName();
    const savedLevels = getSavedLevels();
    const initialLevel =
      savedLevels.find((level) => level.name === initialLevelName) ??
      savedLevels[0];
    if (initialLevel) {
      this.loadLevel(initialLevel);
    } else {
      this.levelName = 'Level1';
      this.spawn = this.getDefaultSpawn();
      this.lantern = undefined;
      this.cages = [];
      this.renderEnemyMarkers();
      this.renderSpawnMarker();
      this.renderLanternMarker();
      this.renderCageMarkers();
    }

    this.input.mouse?.disableContextMenu();
    window.addEventListener('keydown', this.handleEditorKeydown);
    window.addEventListener(
      'anton-adventure-levels-changed',
      this.handleSharedLevelsChanged,
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.removeEditorUI, this);
  }

  update() {
    const pointer = this.input.activePointer;
    if (this.ignoreWorldInputUntilRelease) {
      if (!pointer.isDown) {
        this.ignoreWorldInputUntilRelease = false;
      }
      return;
    }

    if (pointer.middleButtonDown() && this.cameraDragStart) {
      const dx = pointer.position.x - this.cameraDragStart.x;
      const dy = pointer.position.y - this.cameraDragStart.y;
      this.cameras.main.scrollX -= dx / this.cameras.main.zoom;
      this.cameras.main.scrollY -= dy / this.cameras.main.zoom;
      this.cameraDragStart = pointer.position.clone();
      return;
    }

    if (
      this.selectionStart &&
      ((this.selectionAction !== 'place' && pointer.rightButtonDown()) ||
        (this.selectionAction === 'place' &&
          this.tool === 'rectangle' &&
          pointer.leftButtonDown()))
    ) {
      const worldPoint = pointer.positionToCamera(
        this.cameras.main,
      ) as Phaser.Math.Vector2;
      this.selectionEnd = this.worldToSelectionTile(worldPoint);
      this.drawSelection();
      return;
    }

    if (pointer.leftButtonDown() || pointer.rightButtonDown()) {
      const worldPoint = pointer.positionToCamera(
        this.cameras.main,
      ) as Phaser.Math.Vector2;
      const tilePoint = this.map.worldToTileXY(worldPoint.x, worldPoint.y);
      if (tilePoint) {
        if (pointer.rightButtonDown()) {
          this.eraseAt(tilePoint.x, tilePoint.y);
        } else if (this.tool === 'tile') {
          this.paintTileAt(tilePoint.x, tilePoint.y);
        } else if (this.tool === 'rotate') {
          if (!this.rotatePointerActive) {
            this.rotateSpikeAt(tilePoint.x, tilePoint.y);
            this.rotatePointerActive = true;
          }
        } else if (this.tool === 'spawn') {
          this.placeSpawnAt(tilePoint.x, tilePoint.y);
        } else if (this.tool === 'lantern') {
          this.placeLanternAt(tilePoint.x, tilePoint.y);
        } else if (this.tool === 'cage') {
          this.placeCageAt(tilePoint.x, tilePoint.y);
        } else if (this.tool !== 'rectangle') {
          this.placeEnemyAt(this.tool, tilePoint.x, tilePoint.y);
        }
      }
    } else if (this.hasUnsavedChanges) {
      this.saveCurrentLevel();
      this.rotatePointerActive = false;
    } else {
      this.rotatePointerActive = false;
    }
  }

  private createEditorUI() {
    this.panel = document.createElement('div');
    Object.assign(this.panel.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      zIndex: '1000',
      display: 'flex',
      flexDirection: 'column',
      gap: '6px',
      maxWidth: 'min(380px, calc(100vw - 24px))',
      padding: '10px',
      borderRadius: '6px',
      background: 'rgba(29, 33, 45, 0.95)',
      color: '#fff',
      fontFamily: 'monospace',
    });

    const toolbar = document.createElement('div');
    Object.assign(toolbar.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '6px',
    });

    this.levelSelect = document.createElement('select');
    this.levelSelect.setAttribute('aria-label', 'Level auswaehlen');
    this.levelSelect.addEventListener('change', () => {
      const selectedLevel = getSavedLevels().find(
        (level) => level.name === this.levelSelect.value,
      );
      if (selectedLevel) {
        this.loadLevel(selectedLevel);
      }
    });

    this.selectedTileLabel = document.createElement('span');
    this.selectedTileLabel.textContent = `Kachel ${this.selectedTile}`;

    toolbar.append(
      this.levelSelect,
      this.createButton('Kacheln', () => {
        this.setTool('tile');
      }),
      this.createButton('Stachel drehen (R / Rechtsziehen)', () => {
        this.setTool('rotate');
      }),
      this.createButton('Rechteck', () => {
        this.setTool('rectangle');
      }),
      this.createButton('Zoom -', () => {
        this.changeZoom(0.8);
      }),
      this.createButton('Zoom +', () => {
        this.changeZoom(1.25);
      }),
      this.createButton('Spawn', () => {
        this.selectSpawnTool();
      }),
      this.createButton('Weisse Laterne', () => {
        this.selectLanternTool();
      }),
      this.createButton('Kaefig', () => {
        this.selectCageTool();
      }),
      this.createButton('Maus', () => {
        this.selectEnemyTool('mouse');
      }),
      this.createButton('Fliege', () => {
        this.selectEnemyTool('fly');
      }),
      this.createButton('Spinne', () => {
        this.selectEnemyTool('spider');
      }),
      this.createButton('Zuklappen', () => {
        this.setEditorCollapsed(true);
      }),
      this.selectedTileLabel,
      this.createButton('Neues Level', () => {
        this.createNewLevel();
      }),
      this.createButton('Speichern', () => {
        this.saveCurrentLevel();
      }),
      this.createButton('Loeschen', () => {
        this.removeCurrentLevel();
      }),
      this.createButton('Export', () => {
        this.exportCurrentLevel();
      }),
      this.createButton('Import', () => {
        this.importLevel();
      }),
      this.createButton('Zurueck zum Spiel', () => {
        this.saveCurrentLevel();
        this.scene.start(KEY.SCENE.GAME);
      }),
    );
    this.panel.append(toolbar, this.createTilePalette());
    this.panel.addEventListener('pointerdown', this.blockWorldInput);
    this.editorToggleButton = this.createButton('Editor oeffnen', () => {
      this.setEditorCollapsed(false);
    });
    Object.assign(this.editorToggleButton.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      zIndex: '1001',
      display: 'none',
    });
    this.editorToggleButton.addEventListener(
      'pointerdown',
      this.blockWorldInput,
    );
    document.body.append(this.panel);
    document.body.append(this.editorToggleButton);
    this.refreshLevelSelect();
  }

  private createTilePalette(): HTMLDivElement {
    const paletteContainer = document.createElement('div');
    Object.assign(paletteContainer.style, {
      width: `${PALETTE_COLUMNS * PALETTE_CELL_SIZE}px`,
      maxWidth: '100%',
      height: '230px',
      overflow: 'auto',
      border: '1px solid #687080',
    });

    this.tilePalette = document.createElement('canvas');
    this.tilePalette.width = PALETTE_COLUMNS * PALETTE_CELL_SIZE;
    this.tilePalette.height =
      Math.ceil(this.tileset.total / PALETTE_COLUMNS) * PALETTE_CELL_SIZE;
    this.tilePalette.setAttribute('aria-label', 'Tileset-Kacheln auswaehlen');
    this.tilePalette.addEventListener('click', (event) => {
      const bounds = this.tilePalette.getBoundingClientRect();
      const column = Math.floor(
        (event.clientX - bounds.left) / PALETTE_CELL_SIZE,
      );
      const row = Math.floor((event.clientY - bounds.top) / PALETTE_CELL_SIZE);
      const localIndex = row * PALETTE_COLUMNS + column;
      if (localIndex < this.tileset.total) {
        this.selectedTile = this.tileset.firstgid + localIndex;
        this.setTool('tile');
        this.renderTilePalette();
        this.setEditorCollapsed(true);
      }
    });
    this.renderTilePalette();

    paletteContainer.append(this.tilePalette);
    return paletteContainer;
  }

  private renderTilePalette() {
    const context = this.tilePalette.getContext('2d');
    if (!context) {
      throw new Error('Die Kachel-Palette konnte nicht gezeichnet werden.');
    }

    const image = this.textures.get(KEY.IMAGE.TILES).getSourceImage();
    if (
      !(image instanceof HTMLImageElement) &&
      !(image instanceof HTMLCanvasElement)
    ) {
      throw new Error('Das Tileset-Bild ist nicht verfuegbar.');
    }
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#1d212d';
    context.fillRect(0, 0, this.tilePalette.width, this.tilePalette.height);

    for (let localIndex = 0; localIndex < this.tileset.total; localIndex += 1) {
      const column = localIndex % PALETTE_COLUMNS;
      const row = Math.floor(localIndex / PALETTE_COLUMNS);
      const sourceColumn = localIndex % this.tileset.columns;
      const sourceRow = Math.floor(localIndex / this.tileset.columns);
      const sourceX =
        this.tileset.tileMargin +
        sourceColumn * (this.tileset.tileWidth + this.tileset.tileSpacing);
      const sourceY =
        this.tileset.tileMargin +
        sourceRow * (this.tileset.tileHeight + this.tileset.tileSpacing);
      const x = column * PALETTE_CELL_SIZE;
      const y = row * PALETTE_CELL_SIZE;

      context.drawImage(
        image,
        sourceX,
        sourceY,
        this.tileset.tileWidth,
        this.tileset.tileHeight,
        x + 3,
        y + 3,
        this.tileset.tileWidth,
        this.tileset.tileHeight,
      );

      if (this.tileset.firstgid + localIndex === this.selectedTile) {
        context.strokeStyle = '#ff4f78';
        context.lineWidth = 3;
        context.strokeRect(
          x + 1,
          y + 1,
          PALETTE_CELL_SIZE - 2,
          PALETTE_CELL_SIZE - 2,
        );
      }
    }

  }

  private changeZoom(multiplier: number) {
    this.cameras.main.setZoom(
      Phaser.Math.Clamp(this.cameras.main.zoom * multiplier, 0.25, 2),
    );
    this.updateCameraBounds();
  }

  private updateCameraBounds() {
    this.cameras.main.setBounds(
      -6400,
      -3200,
      this.map.widthInPixels + 12800,
      this.map.heightInPixels + 6400,
    );
  }

  private drawLevelBounds() {
    if (!this.levelBoundsGraphics) {
      return;
    }
    this.levelBoundsGraphics
      .clear()
      .fillStyle(LEVEL_BACKGROUND_COLOR, 1)
      .fillRect(0, 0, this.map.widthInPixels, this.map.heightInPixels)
      .lineStyle(2, 0xffffff, 0.6)
      .strokeRect(0, 0, this.map.widthInPixels, this.map.heightInPixels);
  }

  private worldToSelectionTile(worldPoint: Phaser.Math.Vector2) {
    const tileX = Phaser.Math.Clamp(
      Math.floor(worldPoint.x / this.map.tileWidth),
      -200,
      399,
    );
    const tileY = Phaser.Math.Clamp(
      Math.floor(worldPoint.y / this.map.tileHeight),
      -100,
      199,
    );
    return new Phaser.Math.Vector2(tileX, tileY);
  }

  private drawSelection() {
    if (!this.selectionStart || !this.selectionEnd || !this.selectionGraphics) {
      return;
    }

    const left = Math.min(this.selectionStart.x, this.selectionEnd.x);
    const top = Math.min(this.selectionStart.y, this.selectionEnd.y);
    const right = Math.max(this.selectionStart.x, this.selectionEnd.x) + 1;
    const bottom = Math.max(this.selectionStart.y, this.selectionEnd.y) + 1;
    const previewColor =
      this.selectionAction === 'erase'
        ? 0xff4f78
        : this.selectionAction === 'rotate'
          ? 0x4fd1c5
          : 0xffffff;

    this.selectionGraphics
      .clear()
      .fillStyle(previewColor, 0.25)
      .fillRect(
        left * this.map.tileWidth,
        top * this.map.tileHeight,
        (right - left) * this.map.tileWidth,
        (bottom - top) * this.map.tileHeight,
      )
      .lineStyle(2, previewColor, 1)
      .strokeRect(
        left * this.map.tileWidth,
        top * this.map.tileHeight,
        (right - left) * this.map.tileWidth,
        (bottom - top) * this.map.tileHeight,
      );
  }

  private applySelection() {
    if (!this.selectionStart || !this.selectionEnd) {
      return;
    }

    const left = Math.min(this.selectionStart.x, this.selectionEnd.x);
    const top = Math.min(this.selectionStart.y, this.selectionEnd.y);
    const right = Math.max(this.selectionStart.x, this.selectionEnd.x) + 1;
    const bottom = Math.max(this.selectionStart.y, this.selectionEnd.y) + 1;

    const minX = Math.min(0, left);
    const minY = Math.min(0, top);
    const maxX = Math.max(this.map.width, right);
    const maxY = Math.max(this.map.height, bottom);
    const width = Math.min(200, maxX - minX);
    const height = Math.min(100, maxY - minY);
    const offsetX = -minX;
    const offsetY = -minY;

    this.resizeMap(width, height, offsetX, offsetY);
    this.enemies = this.enemies.map((enemy) => ({
      ...enemy,
      x: enemy.x + offsetX * this.map.tileWidth,
      y: enemy.y + offsetY * this.map.tileHeight,
    }));
    this.spawn = {
      x: this.spawn.x + offsetX * this.map.tileWidth,
      y: this.spawn.y + offsetY * this.map.tileHeight,
    };
    if (this.lantern) {
      this.lantern = {
        x: this.lantern.x + offsetX * this.map.tileWidth,
        y: this.lantern.y + offsetY * this.map.tileHeight,
      };
    }
    this.cages = this.cages.map((cage) => ({
      x: cage.x + offsetX * this.map.tileWidth,
      y: cage.y + offsetY * this.map.tileHeight,
    }));
    this.renderEnemyMarkers();
    this.renderSpawnMarker();
    this.renderLanternMarker();
    this.renderCageMarkers();
    this.drawLevelBounds();
    this.hasUnsavedChanges = true;

    this.selectionStart = undefined;
    this.selectionEnd = undefined;
    this.selectionGraphics?.clear();
  }

  private applyRotateSelection() {
    if (!this.selectionStart || !this.selectionEnd) {
      return;
    }

    const left = Math.min(this.selectionStart.x, this.selectionEnd.x);
    const top = Math.min(this.selectionStart.y, this.selectionEnd.y);
    const right = Math.max(this.selectionStart.x, this.selectionEnd.x) + 1;
    const bottom = Math.max(this.selectionStart.y, this.selectionEnd.y) + 1;

    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const tile = this.groundLayer.getTileAt(x, y);
        if (tile?.index === TILE.SPIKE) {
          this.rotateSpikeAt(x, y);
        }
      }
    }

    this.selectionStart = undefined;
    this.selectionEnd = undefined;
    this.selectionGraphics?.clear();
  }

  private applyEraseSelection() {
    if (!this.selectionStart || !this.selectionEnd) {
      return;
    }

    const left = Math.min(this.selectionStart.x, this.selectionEnd.x);
    const top = Math.min(this.selectionStart.y, this.selectionEnd.y);
    const right = Math.max(this.selectionStart.x, this.selectionEnd.x) + 1;
    const bottom = Math.max(this.selectionStart.y, this.selectionEnd.y) + 1;

    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        if (this.groundLayer.getTileAt(x, y)) {
          this.groundLayer.removeTileAt(x, y);
          this.hasUnsavedChanges = true;
        }
      }
    }

    const remainingEnemies = this.enemies.filter(
      (enemy) =>
        !(
          Math.floor(enemy.x / this.map.tileWidth) >= left &&
          Math.floor(enemy.x / this.map.tileWidth) < right &&
          Math.floor(enemy.y / this.map.tileHeight) >= top &&
          Math.floor(enemy.y / this.map.tileHeight) < bottom
        ),
    );
    if (remainingEnemies.length !== this.enemies.length) {
      this.enemies = remainingEnemies;
      this.renderEnemyMarkers();
      this.hasUnsavedChanges = true;
    }

    const spawnTileX = Math.floor(this.spawn.x / this.map.tileWidth);
    const spawnTileY = Math.floor(this.spawn.y / this.map.tileHeight);
    if (
      spawnTileX >= left &&
      spawnTileX < right &&
      spawnTileY >= top &&
      spawnTileY < bottom
    ) {
      this.spawn = { x: 160, y: 192 };
      this.renderSpawnMarker();
      this.hasUnsavedChanges = true;
    }

    this.selectionStart = undefined;
    this.selectionEnd = undefined;
    this.selectionAction = 'place';
    this.selectionGraphics?.clear();
  }

  private resizeMap(width: number, height: number, offsetX = 0, offsetY = 0) {
    if (width === this.map.width && height === this.map.height) {
      return;
    }

    const oldWidth = this.groundLayer.layer.width;
    const oldHeight = this.groundLayer.layer.height;
    const oldTiles = Array.from({ length: oldHeight }, (_, y) =>
      Array.from({ length: oldWidth }, (_, x) =>
        this.groundLayer.getTileAt(x, y)
          ? {
              index: this.groundLayer.getTileAt(x, y)?.index ?? -1,
              rotation: this.groundLayer.getTileAt(x, y)?.rotation ?? 0,
              flipX: this.groundLayer.getTileAt(x, y)?.flipX ?? false,
              flipY: this.groundLayer.getTileAt(x, y)?.flipY ?? false,
              collides: this.groundLayer.getTileAt(x, y)?.collides ?? false,
            }
          : null,
      ),
    );

    const newData = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => null),
    );
    this.groundLayer.layer.data =
      newData as unknown as Phaser.Tilemaps.Tile[][];
    this.groundLayer.layer.width = width;
    this.groundLayer.layer.height = height;
    this.groundLayer.layer.widthInPixels = width * this.map.tileWidth;
    this.groundLayer.layer.heightInPixels = height * this.map.tileHeight;
    this.map.width = width;
    this.map.height = height;
    this.map.widthInPixels = width * this.map.tileWidth;
    this.map.heightInPixels = height * this.map.tileHeight;
    this.groundLayer.setSize(
      width * this.map.tileWidth,
      height * this.map.tileHeight,
    );

    for (let y = 0; y < oldHeight; y += 1) {
      for (let x = 0; x < oldWidth; x += 1) {
        const oldTile = oldTiles[y][x];
        const newX = x + offsetX;
        const newY = y + offsetY;
        if (
          oldTile &&
          oldTile.index >= 0 &&
          newX >= 0 &&
          newX < width &&
          newY >= 0 &&
          newY < height
        ) {
          const tile = this.groundLayer.putTileAt(oldTile.index, newX, newY);
          if (tile) {
            tile.rotation = oldTile.rotation;
            tile.setFlip(oldTile.flipX, oldTile.flipY);
            tile.setCollision(oldTile.collides);
          }
        }
      }
    }

    this.templateTransforms = Array.from({ length: height }, (_, y) =>
      Array.from(
        { length: width },
        (_, x) =>
          this.templateTransforms[y - offsetY]?.[x - offsetX] ?? {
            index: -1,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
      ),
    );
    this.updateCameraBounds();
    this.drawLevelBounds();
  }

  private setTool(tool: ActiveEditorTool) {
    this.tool = tool;
    this.selectedTileLabel.textContent =
      tool === 'tile'
        ? `Kachel ${this.selectedTile}`
        : tool === 'rectangle'
          ? `Rechteck: Kachel ${this.selectedTile}`
          : tool === 'rotate'
            ? 'Stacheln drehen: Rechtsziehen'
            : tool === 'spawn'
              ? 'Spawnpunkt: Katze'
              : tool === 'lantern'
                ? 'Laterne: Naechstes Level'
                : tool === 'cage'
                  ? 'Kaefig platzieren'
                  : `Gegner: ${tool}`;
  }

  private selectSpawnTool() {
    this.setTool('spawn');
    this.setEditorCollapsed(true);
  }

  private selectLanternTool() {
    this.setTool('lantern');
    this.setEditorCollapsed(true);
  }

  private selectCageTool() {
    this.setTool('cage');
    this.setEditorCollapsed(true);
  }

  private selectEnemyTool(type: SavedEnemy['type']) {
    this.setTool(type);
    this.setEditorCollapsed(true);
  }

  private setEditorCollapsed(collapsed: boolean) {
    if (collapsed && this.hasUnsavedChanges) {
      this.saveCurrentLevel();
    }

    if (this.panel) {
      this.panel.style.display = collapsed ? 'none' : 'flex';
    }
    if (this.editorToggleButton) {
      this.editorToggleButton.style.display = collapsed ? 'block' : 'none';
      this.editorToggleButton.textContent = collapsed
        ? `Editor oeffnen (${this.tool === 'tile' ? `Kachel ${this.selectedTile}` : this.tool})`
        : 'Editor oeffnen';
    }
  }

  private createButton(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      try {
        action();
      } catch (error) {
        this.showError(error);
      }
    });
    return button;
  }

  private createNewLevel() {
    const name = window.prompt('Wie soll das Level heissen?', 'Neues Level');
    if (!name?.trim()) {
      return;
    }

    const newLevelName = name.trim();
    const existingLevel = getSavedLevels().some(
      (level) => level.name === newLevelName,
    );
    if (
      existingLevel &&
      !window.confirm(`"${newLevelName}" existiert bereits. Ersetzen?`)
    ) {
      return;
    }

    this.levelName = newLevelName;
    this.clearGroundLayer();
    this.enemies = [];
    this.spawn = { x: 160, y: 192 };
    this.lantern = undefined;
    this.cages = [];
    this.drawLevelBounds();
    this.renderEnemyMarkers();
    this.renderSpawnMarker();
    this.renderLanternMarker();
    this.renderCageMarkers();
    this.hasUnsavedChanges = true;
    this.saveCurrentLevel();
  }

  private saveCurrentLevel() {
    const tiles = Array.from({ length: this.map.height }, (_, y) =>
      Array.from(
        { length: this.map.width },
        (_, x) => this.groundLayer.getTileAt(x, y)?.index ?? -1,
      ),
    );
    const rotations = Array.from({ length: this.map.height }, (_, y) =>
      Array.from(
        { length: this.map.width },
        (_, x) => this.groundLayer.getTileAt(x, y)?.rotation ?? 0,
      ),
    );
    const flipX = Array.from({ length: this.map.height }, (_, y) =>
      Array.from(
        { length: this.map.width },
        (_, x) => this.groundLayer.getTileAt(x, y)?.flipX ?? false,
      ),
    );
    const flipY = Array.from({ length: this.map.height }, (_, y) =>
      Array.from(
        { length: this.map.width },
        (_, x) => this.groundLayer.getTileAt(x, y)?.flipY ?? false,
      ),
    );
    const collisions = Array.from({ length: this.map.height }, (_, y) =>
      Array.from(
        { length: this.map.width },
        (_, x) => this.groundLayer.getTileAt(x, y)?.collides ?? false,
      ),
    );
    saveLevel({
      name: this.levelName,
      width: this.map.width,
      height: this.map.height,
      tiles,
      rotations,
      flipX,
      flipY,
      collisions,
      enemies: this.enemies,
      spawn: this.spawn,
      lantern: this.lantern,
      cages: this.cages,
    });
    this.hasUnsavedChanges = false;
    this.refreshLevelSelect();
  }

  private loadLevel(level: SavedLevel) {
    validateLevelDimensions(level, this.map.width, this.map.height);
    this.resizeMap(level.width, level.height);
    this.levelName = level.name;
    this.clearGroundLayer();

    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        const index = level.tiles[y][x];
        if (index >= 0) {
          const tile = this.groundLayer.putTileAt(index, x, y);
          const templateTile = this.templateTransforms[y]?.[x];
          const unchangedTemplateTile = templateTile?.index === index;
          if (tile) {
            tile.rotation =
              level.rotations?.[y]?.[x] ??
              (unchangedTemplateTile ? (templateTile?.rotation ?? 0) : 0);
            tile.setFlip(
              level.flipX?.[y]?.[x] ??
                (unchangedTemplateTile && (templateTile?.flipX ?? false)),
              level.flipY?.[y]?.[x] ??
                (unchangedTemplateTile && (templateTile?.flipY ?? false)),
            );
          }
          tile?.setCollision(
            level.collisions?.[y]?.[x] ??
              (this.collidingTileIndexes.has(index) ||
                index === TILE.BOX ||
                index === TILE.SPIKE),
          );
        }
      }
    }

    this.enemies = level.enemies
      ? level.enemies.map((enemy) => ({ ...enemy }))
      : this.getDefaultEnemies();
    this.spawn = level.spawn ? { ...level.spawn } : this.getDefaultSpawn();
    this.lantern = level.lantern ? { ...level.lantern } : undefined;
    this.cages = level.cages ? level.cages.map((cage) => ({ ...cage })) : [];
    this.renderEnemyMarkers();
    this.renderSpawnMarker();
    this.renderLanternMarker();
    this.renderCageMarkers();
    this.drawLevelBounds();
    selectLevel(level.name);
    this.hasUnsavedChanges = false;
    this.refreshLevelSelect();
  }

  private removeCurrentLevel() {
    const exists = getSavedLevels().some(
      (level) => level.name === this.levelName,
    );
    if (!exists) {
      window.alert('Dieses Level wurde noch nicht gespeichert.');
      return;
    }
    if (!window.confirm(`"${this.levelName}" wirklich loeschen?`)) {
      return;
    }

    deleteLevel(this.levelName);
    this.levelName = 'Level1';
    this.clearGroundLayer();
    this.enemies = [];
    this.spawn = { x: 160, y: 192 };
    this.lantern = undefined;
    this.cages = [];
    this.renderEnemyMarkers();
    this.renderSpawnMarker();
    this.renderLanternMarker();
    this.renderCageMarkers();
    const nextLevel = getSavedLevels()[0];
    if (nextLevel) {
      this.loadLevel(nextLevel);
    } else {
      this.hasUnsavedChanges = false;
      this.refreshLevelSelect();
    }
  }

  private exportCurrentLevel() {
    this.saveCurrentLevel();
    const level = getSavedLevels().find(
      (savedLevel) => savedLevel.name === this.levelName,
    );
    if (!level) {
      throw new Error('Das Level konnte nicht fuer den Export geladen werden.');
    }

    const blob = new Blob([JSON.stringify(level, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.levelName.replace(/[^a-z0-9_-]/gi, '-')}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private importLevel() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) {
        void this.readImportedLevel(file);
      }
    });
    input.click();
  }

  private async readImportedLevel(file: File) {
    try {
      const level = JSON.parse(await file.text()) as SavedLevel;
      validateLevelDimensions(level, this.map.width, this.map.height);
      if (
        typeof level.name !== 'string' ||
        !level.name.trim() ||
        !level.tiles.every((row) =>
          row.every((tile) => Number.isInteger(tile) && tile >= -1),
        )
      ) {
        throw new Error('Die Datei enthaelt kein gueltiges Level.');
      }
      this.loadLevel({ ...level, name: level.name.trim() });
      this.saveCurrentLevel();
    } catch (error) {
      this.showError(error);
    }
  }

  private clearGroundLayer() {
    this.groundLayer.forEachTile((tile) => {
      this.groundLayer.removeTileAt(tile.x, tile.y);
    });
  }

  private paintTileAt(tileX: number, tileY: number) {
    const existingTile = this.groundLayer.getTileAt(tileX, tileY);
    if (existingTile?.index === this.selectedTile) {
      return;
    }

    const tile = this.groundLayer.putTileAt(this.selectedTile, tileX, tileY);
    if (tile) {
      tile.rotation = 0;
      tile.resetFlip();
      tile.setCollision(
        this.collidingTileIndexes.has(this.selectedTile) ||
          this.selectedTile === TILE.BOX ||
          this.selectedTile === TILE.SPIKE,
      );
      this.hasUnsavedChanges = true;
    }
  }

  private rotateSpikeAt(tileX: number, tileY: number) {
    const tile = this.groundLayer.getTileAt(tileX, tileY);
    if (!tile || tile.index !== TILE.SPIKE) {
      return;
    }

    const normalizedRotation =
      ((tile.rotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const rotations = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
    const currentIndex = rotations.findIndex(
      (rotation) => Math.abs(normalizedRotation - rotation) < 0.001,
    );
    tile.rotation = rotations[(currentIndex + 1) % rotations.length];
    this.hasUnsavedChanges = true;
  }

  private eraseAt(tileX: number, tileY: number) {
    const tile = this.groundLayer.getTileAt(tileX, tileY);
    if (tile) {
      this.groundLayer.removeTileAt(tileX, tileY);
      this.hasUnsavedChanges = true;
    }

    if (
      Math.floor(this.spawn.x / this.map.tileWidth) === tileX &&
      Math.floor(this.spawn.y / this.map.tileHeight) === tileY
    ) {
      this.spawn = { x: 160, y: 192 };
      this.renderSpawnMarker();
      this.hasUnsavedChanges = true;
    }

    if (
      this.lantern &&
      Math.floor(this.lantern.x / this.map.tileWidth) === tileX &&
      Math.floor(this.lantern.y / this.map.tileHeight) === tileY
    ) {
      this.lantern = undefined;
      this.renderLanternMarker();
      this.hasUnsavedChanges = true;
    }

    const cageIndex = this.cages.findIndex(
      (cage) =>
        Math.floor(cage.x / this.map.tileWidth) === tileX &&
        Math.floor(cage.y / this.map.tileHeight) === tileY,
    );
    if (cageIndex >= 0) {
      this.cages.splice(cageIndex, 1);
      this.renderCageMarkers();
      this.hasUnsavedChanges = true;
    }

    const remainingEnemies = this.enemies.filter(
      (enemy) =>
        Math.floor(enemy.x / this.map.tileWidth) !== tileX ||
        Math.floor(enemy.y / this.map.tileHeight) !== tileY,
    );
    if (remainingEnemies.length !== this.enemies.length) {
      this.enemies = remainingEnemies;
      this.renderEnemyMarkers();
      this.hasUnsavedChanges = true;
    }
  }

  private placeEnemyAt(type: SavedEnemy['type'], tileX: number, tileY: number) {
    const x = (tileX + 0.5) * this.map.tileWidth;
    const y = (tileY + 0.5) * this.map.tileHeight;
    if (
      this.enemies.some(
        (enemy) =>
          enemy.type === type &&
          Math.floor(enemy.x / this.map.tileWidth) === tileX &&
          Math.floor(enemy.y / this.map.tileHeight) === tileY,
      )
    ) {
      return;
    }

    this.enemies.push({ type, x, y });
    this.renderEnemyMarkers();
    this.hasUnsavedChanges = true;
  }

  private placeSpawnAt(tileX: number, tileY: number) {
    this.spawn = {
      x: (tileX + 0.5) * this.map.tileWidth,
      y: (tileY + 0.5) * this.map.tileHeight,
    };
    this.renderSpawnMarker();
    this.hasUnsavedChanges = true;
  }

  private placeLanternAt(tileX: number, tileY: number) {
    this.lantern = {
      x: (tileX + 0.5) * this.map.tileWidth,
      y: (tileY + 0.5) * this.map.tileHeight,
    };
    this.renderLanternMarker();
    this.hasUnsavedChanges = true;
  }

  private placeCageAt(tileX: number, tileY: number) {
    const cage = {
      x: (tileX + 0.5) * this.map.tileWidth,
      y: (tileY + 0.5) * this.map.tileHeight,
    };
    const existingIndex = this.cages.findIndex(
      (position) =>
        Math.abs(position.x - cage.x) < 1 &&
        Math.abs(position.y - cage.y) < 1,
    );
    if (existingIndex >= 0) {
      this.cages.splice(existingIndex, 1);
    } else {
      this.cages.push(cage);
    }
    this.renderCageMarkers();
    this.hasUnsavedChanges = true;
  }

  private getDefaultSpawn(): { x: number; y: number } {
    const spawnPoint = this.map.findObject(
      TILEMAP_LAYER.OBJECTS,
      ({ name }) => name === TILEMAP_OBJECT.SPAWN_POINT,
    );
    if (spawnPoint?.x !== undefined && spawnPoint.y !== undefined) {
      return { x: spawnPoint.x, y: spawnPoint.y };
    }
    return { x: 160, y: 192 };
  }

  private getDefaultEnemies(): SavedEnemy[] {
    const objects =
      this.map.getObjectLayer(TILEMAP_LAYER.OBJECTS)?.objects ?? [];
    const enemies: SavedEnemy[] = [];
    for (const { name, x, y } of objects) {
      if (x === undefined || y === undefined) {
        continue;
      }
      if (name === TILEMAP_OBJECT.MOUSE_ENEMY) {
        enemies.push({ type: 'mouse', x, y });
      } else if (name === TILEMAP_OBJECT.FLY_ENEMY) {
        enemies.push({ type: 'fly', x, y });
      }
    }

    return [
      ...enemies,
      ...SPIDER_START_POSITIONS.map(({ x, y }) => ({
        type: 'spider' as const,
        x,
        y,
      })),
    ];
  }

  private renderEnemyMarkers() {
    this.enemyMarkers.forEach((marker) => {
      marker.destroy();
    });
    this.enemyMarkers = this.enemies.map(({ type, x, y }) => {
      const texture =
        type === 'mouse'
          ? KEY.SPRITESHEET.MOUSE_ENEMY
          : type === 'fly'
            ? KEY.SPRITESHEET.FLY_ENEMY
            : KEY.SPRITESHEET.SPIDER_ENEMY;
      return this.add.sprite(x, y, texture, 0).setDepth(10);
    });
  }

  private renderLanternMarker() {
    this.lanternMarker?.destroy();
    if (!this.lantern) {
      return;
    }
    this.lanternMarker = this.add
      .rectangle(this.lantern.x, this.lantern.y, 24, 24, 0xffe8a3)
      .setStrokeStyle(3, 0xffffff)
      .setDepth(12);
  }

  private renderCageMarkers() {
    this.cageMarkers.forEach((marker) => marker.destroy());
    this.cageMarkers = this.cages.map((cage) =>
      this.add.image(cage.x, cage.y, KEY.IMAGE.CAGE).setDepth(12),
    );
  }

  private renderSpawnMarker() {
    this.spawnMarker?.destroy();
    this.spawnMarker = this.add
      .sprite(this.spawn.x, this.spawn.y, KEY.SPRITESHEET.PLAYER, 0)
      .setDepth(11)
      .setTint(0x4ade80);
  }

  private refreshLevelSelect() {
    const levels = getSavedLevels();
    if (!levels.some((level) => level.name === this.levelName)) {
      levels.push({
        name: this.levelName,
        width: this.map.width,
        height: this.map.height,
        tiles: [],
      });
    }

    this.levelSelect.replaceChildren();
    for (const level of levels) {
      const option = document.createElement('option');
      option.value = level.name;
      option.textContent = level.name;
      option.selected = level.name === this.levelName;
      this.levelSelect.append(option);
    }
  }

  private showError(error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Ein unbekannter Fehler ist aufgetreten.';
    window.alert(`Level-Editor: ${message}`);
  }

  private removeEditorUI() {
    window.removeEventListener('keydown', this.handleEditorKeydown);
    window.removeEventListener(
      'anton-adventure-levels-changed',
      this.handleSharedLevelsChanged,
    );
    this.panel?.removeEventListener('pointerdown', this.blockWorldInput);
    this.editorToggleButton?.removeEventListener(
      'pointerdown',
      this.blockWorldInput,
    );
    this.panel?.remove();
    this.panel = undefined;
    this.editorToggleButton?.remove();
    this.editorToggleButton = undefined;
  }
}
