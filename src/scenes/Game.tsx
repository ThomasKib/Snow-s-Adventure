import Phaser from 'phaser';

import {
  KEY,
  TILE,
  TILEMAP_LAYER,
  TILEMAP_OBJECT,
  TILESET_NAME,
} from '../constants';
import { FlyEnemy, MouseEnemy, Player, Spider } from '../sprites';
import {
  getActiveLevel,
  getCollectedSecretCoordinates,
  getNextLevel,
  hasCollectedAllGameSecrets,
  markLevelCompleted,
  markSecretCollected,
  selectLevel,
  validateLevelDimensions,
} from '../utils/levels';
import {
  abandonSpeedrun,
  beginSpeedrunLevel,
  finishSpeedrunLevel,
  finishSpeedrunTimer,
  formatSpeedrunTime,
  getRunningSpeedrunTime,
  initializeTutorialSpeedrunTimer,
  isSpeedrunModeActive,
  pauseSpeedrunTimer,
  resumeSpeedrunLevelTimer,
  resumeSpeedrunTimer,
  unlockSpeedrunMode,
} from '../utils/speedrunTimer';

const SPIDER_START_POSITIONS = [{ x: 80, y: 64 }];

const SPIKE_FRAME_WIDTH = 32;
const SPIKE_FRAME_HEIGHT = 32;
const SPIKE_HITBOX = {
  width: 32,
  height: 6,
  offsetX: 0,
  offsetY: 26,
};
const MORTY_UNLOCKED_KEY = 'anton-adventure-morty-unlocked';
const LUCY_UNLOCKED_KEY = 'anton-adventure-lucy-unlocked';
const MAMA_UNLOCKED_KEY = 'anton-adventure-mama-unlocked';
const ANTON_POSITION = { x: 320, y: 736 };
const ANTON_DIALOGUE =
  'Snow!!! Mama wurde gefangen genommen.\nSchnell, du musst ihr helfen';
const ANTON_ANGRY_DIALOGUE = 'Leck Eier!! jetzt looos!!';
const ANTON_DIALOGUE_DURATION_MS = 4000;
const WASD_DESCRIPTION = 'A,S,D to move';
const DASH_DESCRIPTION = 'Shift to Dash';
const ATTACK_DESCRIPTION = 'Space to Attack';
const MAMA_DIALOGUE = 'Daaaaanke Snow, du hast mich gerettet!';
const FINAL_LEVEL = 6;
const CAGE_RESCUE_ANIMATION = 'CAGE_RESCUE';

interface SpikeHitbox {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

function isLevelName(name: string, levelNumber: number): boolean {
  return /^level\s*-?[_ ]?\d+$/i.test(name.trim())
    ? Number(/(\d+)$/.exec(name.trim())?.[1]) === levelNumber
    : false;
}

function getRotatedSpikeHitbox(angle: number): SpikeHitbox {
  const degrees = ((Phaser.Math.RadToDeg(angle) % 360) + 360) % 360;
  const normalizedDegrees = Math.round(degrees / 90) * 90;

  switch (normalizedDegrees % 360) {
    case 90:
      return {
        width: SPIKE_HITBOX.height,
        height: SPIKE_HITBOX.width,
        offsetX:
          SPIKE_FRAME_HEIGHT - (SPIKE_HITBOX.offsetY + SPIKE_HITBOX.height),
        offsetY: SPIKE_HITBOX.offsetX,
      };
    case 180:
      return {
        width: SPIKE_HITBOX.width,
        height: SPIKE_HITBOX.height,
        offsetX:
          SPIKE_FRAME_WIDTH - (SPIKE_HITBOX.offsetX + SPIKE_HITBOX.width),
        offsetY:
          SPIKE_FRAME_HEIGHT - (SPIKE_HITBOX.offsetY + SPIKE_HITBOX.height),
      };
    case 270:
      return {
        width: SPIKE_HITBOX.height,
        height: SPIKE_HITBOX.width,
        offsetX: SPIKE_HITBOX.offsetY,
        offsetY:
          SPIKE_FRAME_HEIGHT - (SPIKE_HITBOX.offsetX + SPIKE_HITBOX.width),
      };
    default:
      return { ...SPIKE_HITBOX };
  }
}

function resizeGroundMap(
  map: Phaser.Tilemaps.Tilemap,
  groundLayer: Phaser.Tilemaps.TilemapLayer,
  width: number,
  height: number,
) {
  if (width === map.width && height === map.height) {
    return;
  }

  const oldWidth = groundLayer.layer.width;
  const oldHeight = groundLayer.layer.height;
  const newData = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      y < oldHeight && x < oldWidth
        ? (groundLayer.layer.data[y]?.[x] ?? null)
        : null,
    ),
  );
  groundLayer.layer.data = newData as unknown as Phaser.Tilemaps.Tile[][];
  groundLayer.layer.width = width;
  groundLayer.layer.height = height;
  groundLayer.layer.widthInPixels = width * map.tileWidth;
  groundLayer.layer.heightInPixels = height * map.tileHeight;
  map.width = width;
  map.height = height;
  map.widthInPixels = width * map.tileWidth;
  map.heightInPixels = height * map.tileHeight;
  groundLayer.setSize(width * map.tileWidth, height * map.tileHeight);
}

function createChainBackground(
  map: Phaser.Tilemaps.Tilemap,
  tileset: Phaser.Tilemaps.Tileset,
  width: number,
  height: number,
  levelName: string,
) {
  const chainLayer = map.createBlankLayer(
    'Chain Background',
    tileset,
    0,
    0,
    width,
    height,
  );
  chainLayer?.setDepth(-10);
  if (!chainLayer) {
    return;
  }

  let seed = (width * 73856093) ^ (height * 19349663);
  for (let index = 0; index < levelName.length; index += 1) {
    seed ^= levelName.charCodeAt(index) * (index + 17);
  }
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const randomInteger = (minimum: number, maximum: number) =>
    minimum + Math.floor(random() * (maximum - minimum + 1));

  let chainX = randomInteger(1, 4);
  while (chainX < width) {
    const chainLength = randomInteger(4, Math.max(5, height - 2));
    const endY = Math.min(height - 1, chainLength);

    for (let y = 0; y < endY; y += 1) {
      chainLayer.putTileAt(TILE.CHAIN, chainX, y);
    }
    chainLayer.putTileAt(TILE.CHAIN_END, chainX, endY);

    chainX += randomInteger(4, 10);
  }
}

export class Game extends Phaser.Scene {
  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Player;
  private mouseEnemyGroup!: Phaser.Physics.Arcade.Group;
  private mouseEnemies: MouseEnemy[] = [];
  private flyEnemyGroup!: Phaser.Physics.Arcade.Group;
  private flyEnemies: FlyEnemy[] = [];
  private spiderGroup!: Phaser.Physics.Arcade.Group;
  private spiders: Spider[] = [];
  private spikeGroup!: Phaser.Physics.Arcade.StaticGroup;
  private lanternBounds: Phaser.Geom.Rectangle[] = [];
  private editorKey?: Phaser.Input.Keyboard.Key;
  private pauseKey!: Phaser.Input.Keyboard.Key;
  private isPlayerDead = false;
  private isLevelTransitioning = false;
  private isUnlockCelebrating = false;
  private isGameComplete = false;
  private isRescuePlaying = false;
  private plainCageObjects: Phaser.GameObjects.Image[] = [];
  private isPaused = false;
  private pauseOverlayObjects: Phaser.GameObjects.GameObject[] = [];
  private antonImage?: Phaser.GameObjects.Image;
  private antonDialogue?: Phaser.GameObjects.Text;
  private antonDialogueTimer?: Phaser.Time.TimerEvent;
  private antonHitCount = 0;
  private speedrunTimerText?: Phaser.GameObjects.Text;

  constructor() {
    super(KEY.SCENE.GAME);
  }

  create() {
    this.isPlayerDead = false;
    this.isLevelTransitioning = false;
    this.isUnlockCelebrating = false;
    this.isGameComplete = false;
    this.isRescuePlaying = false;
    this.isPaused = false;
    this.plainCageObjects = [];
    this.lanternBounds = [];
    this.pauseOverlayObjects = [];
    this.speedrunTimerText = undefined;
    this.antonImage = undefined;
    this.antonDialogue = undefined;
    this.antonDialogueTimer = undefined;
    this.antonHitCount = 0;
    this.physics.world.resume();
    this.anims.resumeAll();

    const savedLevel = getActiveLevel();
    if (savedLevel?.name.trim().toLowerCase() === 'tutorial') {
      initializeTutorialSpeedrunTimer();
    } else {
      resumeSpeedrunTimer();
    }
    if (savedLevel) {
      beginSpeedrunLevel(savedLevel.name);
      resumeSpeedrunLevelTimer();
    }
    if (isSpeedrunModeActive()) {
      this.speedrunTimerText = this.add
        .text(1168, 30, 'Time: 00:00:00.00', {
          fontFamily: 'monospace',
          fontSize: '22px',
          color: '#ebcb8b',
          fontStyle: 'bold',
          backgroundColor: '#1d212d',
          padding: { x: 10, y: 6 },
        })
        .setOrigin(1, 0)
        .setScrollFactor(0)
        .setDepth(400);
    }
    const map = this.make.tilemap({ key: KEY.TILEMAP.PLATFORMER });
    const tileset = map.addTilesetImage(TILESET_NAME, KEY.IMAGE.TILES)!;
    map.createLayer(TILEMAP_LAYER.BACKGROUND, tileset)?.setVisible(false);
    map.createLayer(TILEMAP_LAYER.FOREGROUND, tileset)?.setVisible(false);
    this.groundLayer = map.createLayer(
      TILEMAP_LAYER.GROUND,
      tileset,
      undefined,
      undefined,
      false,
    ) as Phaser.Tilemaps.TilemapLayer;

    if (savedLevel) {
      validateLevelDimensions(savedLevel, map.width, map.height);
      resizeGroundMap(
        map,
        this.groundLayer,
        savedLevel.width,
        savedLevel.height,
      );
      const collidingTileIndexes = new Set<number>();
      const templateTransforms = Array.from({ length: map.height }, (_, y) =>
        Array.from({ length: map.width }, (_, x) => {
          const tile = this.groundLayer.getTileAt(x, y);
          return {
            index: tile?.index ?? -1,
            rotation: tile?.rotation ?? 0,
            flipX: tile?.flipX ?? false,
            flipY: tile?.flipY ?? false,
          };
        }),
      );
      this.groundLayer.setCollisionByProperty({ collides: true });
      this.groundLayer.forEachTile((tile) => {
        if (tile.collides) {
          collidingTileIndexes.add(tile.index);
        }
      });
      this.groundLayer.forEachTile((tile) => {
        this.groundLayer.removeTileAt(tile.x, tile.y);
      });
      for (let y = 0; y < savedLevel.height; y += 1) {
        for (let x = 0; x < savedLevel.width; x += 1) {
          const index = savedLevel.tiles[y][x];
          if (index >= 0) {
            const tile = this.groundLayer.putTileAt(index, x, y);
            if (tile) {
              const templateTile = templateTransforms[y][x];
              const unchangedTemplateTile = templateTile.index === index;
              tile.rotation =
                savedLevel.rotations?.[y]?.[x] ??
                (unchangedTemplateTile ? templateTile.rotation : 0);
              tile.setFlip(
                savedLevel.flipX?.[y]?.[x] ??
                  (unchangedTemplateTile && templateTile.flipX),
                savedLevel.flipY?.[y]?.[x] ??
                  (unchangedTemplateTile && templateTile.flipY),
              );
              tile.setCollision(
                savedLevel.collisions?.[y]?.[x] ??
                  (collidingTileIndexes.has(index) ||
                    index === TILE.BOX ||
                    index === TILE.SPIKE),
              );
            }
          }
        }

        createChainBackground(
          map,
          tileset,
          map.width,
          map.height,
          savedLevel?.name ?? 'default',
        );
      }

      const collectedSecrets = getCollectedSecretCoordinates(savedLevel.name);
      this.groundLayer.forEachTile((tile) => {
        if (
          tile.index === TILE.SECRET &&
          collectedSecrets.has(`${String(tile.x)}:${String(tile.y)}`)
        ) {
          this.groundLayer.removeTileAt(tile.x, tile.y);
        }
      });
    }

    const spawn = savedLevel?.spawn ?? this.getDefaultSpawn(map);
    const selectedPlayerTexture = this.registry.get('selectedPlayerTexture');
    const mamaUnlocked = localStorage.getItem(MAMA_UNLOCKED_KEY) === 'true';
    const playerTexture = [
      KEY.SPRITESHEET.PLAYER,
      KEY.SPRITESHEET.PLAYER_GRAY_CAT,
      KEY.SPRITESHEET.PLAYER_BLACK_CAT,
      ...(mamaUnlocked ? [KEY.SPRITESHEET.PLAYER_MAMA] : []),
    ].includes(selectedPlayerTexture)
      ? selectedPlayerTexture
      : KEY.SPRITESHEET.PLAYER;
    this.player = new Player(this, spawn.x, spawn.y, playerTexture);

    // Collide the player against the ground layer
    this.groundLayer.setCollisionByProperty({ collides: true });
    this.physics.world.addCollider(this.player, this.groundLayer);

    const objectLayer = map.getObjectLayer(TILEMAP_LAYER.OBJECTS);
    const mouseSpawnPoints =
      savedLevel?.enemies?.filter(({ type }) => type === 'mouse') ??
      objectLayer?.objects.filter(
        ({ name }) => name === TILEMAP_OBJECT.MOUSE_ENEMY,
      ) ??
      [];
    this.mouseEnemyGroup = this.physics.add.group();
    this.mouseEnemies = mouseSpawnPoints.map(({ x, y }) => {
      if (x === undefined || y === undefined) {
        throw new Error('Mouse Enemy objects need x and y coordinates.');
      }

      const enemy = new MouseEnemy(this, x, y, this.groundLayer);
      this.mouseEnemyGroup.add(enemy);
      return enemy;
    });
    this.physics.world.addCollider(this.mouseEnemyGroup, this.groundLayer);

    const flySpawnPoints =
      savedLevel?.enemies?.filter(({ type }) => type === 'fly') ??
      objectLayer?.objects.filter(
        ({ name }) => name === TILEMAP_OBJECT.FLY_ENEMY,
      ) ??
      [];
    this.flyEnemyGroup = this.physics.add.group();
    this.flyEnemies = flySpawnPoints.map(({ x, y }) => {
      if (x === undefined || y === undefined) {
        throw new Error('Fly Enemy objects need x and y coordinates.');
      }

      const enemy = new FlyEnemy(this, x, y);
      this.flyEnemyGroup.add(enemy);
      return enemy;
    });

    this.spiderGroup = this.physics.add.group();
    const spiderSpawnPoints =
      savedLevel?.enemies?.filter(({ type }) => type === 'spider') ??
      SPIDER_START_POSITIONS;
    this.spiders = spiderSpawnPoints.map(({ x, y }) => {
      const spider = new Spider(this, x, y, this.groundLayer);
      this.spiderGroup.add(spider);
      return spider;
    });
    this.physics.world.addCollider(this.spiderGroup, this.groundLayer);

    // The map contains a row of spikes. The spike only take a small sliver of the tile graphic, so
    // if we let arcade physics treat the spikes as colliding, the player will collide while the
    // sprite is hovering over the spikes. We'll remove the spike tiles and turn them into sprites
    // so that we give them a more fitting hitbox
    this.spikeGroup = this.physics.add.staticGroup();
    this.groundLayer.forEachTile((tile) => {
      if (tile.index === TILE.SPIKE) {
        const spike = this.spikeGroup.create(
          tile.getCenterX(),
          tile.getCenterY(),
          KEY.IMAGE.SPIKE,
        ) as Phaser.Physics.Arcade.Sprite;
        const spikeBody = spike.body as Phaser.Physics.Arcade.StaticBody;

        // The map has spikes rotated in Tiled (z key), so parse out that angle to the correct body
        // placement
        spike.rotation = tile.rotation;
        const hitbox = getRotatedSpikeHitbox(tile.rotation);
        spikeBody
          .setSize(hitbox.width, hitbox.height, false)
          .setOffset(hitbox.offsetX, hitbox.offsetY);

        this.groundLayer.removeTileAt(tile.x, tile.y);
      }
    });
    this.cameras.main.startFollow(this.player);
    this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

    if (savedLevel?.lantern) {
      this.lanternBounds.push(
        new Phaser.Geom.Rectangle(
          savedLevel.lantern.x - 16,
          savedLevel.lantern.y - 16,
          32,
          32,
        ),
      );
      this.add
        .rectangle(savedLevel.lantern.x, savedLevel.lantern.y, 24, 24, 0xffe8a3)
        .setStrokeStyle(3, 0xffffff)
        .setDepth(5);
    }

    savedLevel?.cages?.forEach((cage) => {
      this.plainCageObjects.push(
        this.add.image(cage.x, cage.y, KEY.IMAGE.CAGE).setDepth(-10),
      );
    });

    this.groundLayer.forEachTile((tile) => {
      if (tile.index === TILE.LANTERN) {
        this.lanternBounds.push(
          new Phaser.Geom.Rectangle(
            tile.getCenterX() - 16,
            tile.getCenterY() - 16,
            32,
            32,
          ),
        );
      }
    });

    if (savedLevel?.name.trim().toLowerCase() === 'tutorial') {
      this.antonImage = this.add
        .image(ANTON_POSITION.x, ANTON_POSITION.y, KEY.IMAGE.ANTON)
        .setOrigin(0.5, 1)
        .setDepth(6);

      this.antonDialogue = this.add
        .text(ANTON_POSITION.x, ANTON_POSITION.y - 112, ANTON_DIALOGUE, {
          fontFamily: 'monospace',
          fontSize: '18px',
          color: '#000',
          backgroundColor: '#fff',
          padding: { x: 14, y: 10 },
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(100)
        .setVisible(false);

      this.groundLayer.forEachTile((tile) => {
        if (tile.index === 140) {
          const description = this.add
            .text(tile.getCenterX(), tile.getCenterY() - 36, WASD_DESCRIPTION, {
              fontFamily: 'monospace',
              fontSize: '16px',
              color: '#fff',
              stroke: '#000',
              strokeThickness: 4,
              align: 'center',
            })
            .setOrigin(0.5)
            .setDepth(100);

          const characterWidth = description.width / WASD_DESCRIPTION.length;
          this.add
            .text(
              description.x - description.width / 2 + characterWidth * 2.5,
              description.y - 24,
              'W',
              {
                fontFamily: 'monospace',
                fontSize: '16px',
                color: '#fff',
                stroke: '#000',
                strokeThickness: 4,
                align: 'center',
              },
            )
            .setOrigin(0.5)
            .setDepth(100);
        }

        if (tile.index === 150) {
          this.add
            .text(tile.getCenterX(), tile.getCenterY() - 36, DASH_DESCRIPTION, {
              fontFamily: 'monospace',
              fontSize: '16px',
              color: '#fff',
              stroke: '#000',
              strokeThickness: 4,
              align: 'center',
            })
            .setOrigin(0.5)
            .setDepth(100);
        }

        if (tile.index === 245) {
          this.add
            .text(
              tile.getCenterX(),
              tile.getCenterY() - 36,
              ATTACK_DESCRIPTION,
              {
                fontFamily: 'monospace',
                fontSize: '16px',
                color: '#fff',
                stroke: '#000',
                strokeThickness: 4,
                align: 'center',
              },
            )
            .setOrigin(0.5)
            .setDepth(100);
        }
      });
    }

    if (import.meta.env.DEV) {
      this.editorKey = this.input.keyboard!.addKey('E');
    }
    this.pauseKey = this.input.keyboard!.addKey(
      Phaser.Input.Keyboard.KeyCodes.ESC,
    );
  }

  update() {
    if (this.speedrunTimerText) {
      const elapsed = getRunningSpeedrunTime();
      if (elapsed !== null) {
        this.speedrunTimerText.setText(`Time: ${formatSpeedrunTime(elapsed)}`);
      }
    }
    if (Phaser.Input.Keyboard.JustDown(this.pauseKey)) {
      this.togglePause();
    }
    if (this.isPaused) {
      return;
    }
    if (
      this.isPlayerDead ||
      this.isLevelTransitioning ||
      this.isUnlockCelebrating ||
      this.isGameComplete
    ) {
      return;
    }
    if (
      import.meta.env.DEV &&
      this.editorKey &&
      Phaser.Input.Keyboard.JustDown(this.editorKey)
    ) {
      pauseSpeedrunTimer();
      abandonSpeedrun();
      this.scene.start(KEY.SCENE.LEVEL_EDITOR);
      return;
    }

    this.player.update();
    this.mouseEnemies.forEach((enemy) => {
      enemy.update();
    });
    this.flyEnemies.forEach((enemy) => {
      enemy.update(this.player);
    });
    this.spiders.forEach((spider) => {
      spider.update(this.player, this.game.loop.delta);
    });
    this.updateEnemyStomp();
    this.updatePlayerAttack();
    this.updateLantern();
    if (
      this.player.y > this.groundLayer.height ||
      this.physics.world.overlap(this.player, this.spikeGroup) ||
      this.physics.world.overlap(this.player, this.mouseEnemyGroup) ||
      this.physics.world.overlap(this.player, this.flyEnemyGroup) ||
      this.physics.world.overlap(this.player, this.spiderGroup)
    ) {
      // Flag that the player is dead so that we can stop update from running in the future
      this.isPlayerDead = true;

      this.cameras.main.shake(100, 0.05);
      this.cameras.main.fade(250, 0, 0, 0);

      // Freeze the player to leave them on screen while fading but remove the marker immediately
      this.player.freeze();

      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.player.destroy();
        this.scene.restart();
      });
    }
  }

  private togglePause() {
    if (this.isPaused) {
      this.resumeGame();
      return;
    }

    this.isPaused = true;
    pauseSpeedrunTimer();
    this.physics.world.pause();
    this.anims.pauseAll();
    this.createPauseOverlay();
  }

  private createPauseOverlay() {
    const background = this.add
      .rectangle(0, 0, 1200, 600, 0x1d212d, 0.82)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(300);
    const panel = this.add
      .rectangle(600, 300, 420, 300, 0x2e3440)
      .setStrokeStyle(5, 0xeceff4)
      .setScrollFactor(0)
      .setDepth(301);
    const title = this.add
      .text(600, 205, 'SPIEL PAUSIERT', {
        fontFamily: 'monospace',
        fontSize: '32px',
        color: '#eceff4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(302);

    const resumeButton = this.add
      .rectangle(600, 290, 300, 65, 0x2e3440)
      .setStrokeStyle(3, 0x2e3440)
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(302);
    const resumeText = this.add
      .text(600, 290, 'FORTSETZEN', {
        fontFamily: 'monospace',
        fontSize: '26px',
        color: '#eceff4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(303);

    const menuButton = this.add
      .rectangle(600, 375, 300, 65, 0x2e3440)
      .setStrokeStyle(3, 0x2e3440)
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(302);
    const menuText = this.add
      .text(600, 375, 'HAUPTMENUE', {
        fontFamily: 'monospace',
        fontSize: '26px',
        color: '#eceff4',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(303);

    this.pauseOverlayObjects = [
      background,
      panel,
      title,
      resumeButton,
      resumeText,
      menuButton,
      menuText,
    ];

    resumeButton.on('pointerover', () => {
      resumeButton.setFillStyle(0xffffff).setStrokeStyle(3, 0xffffff);
      resumeText.setColor('#2e3440');
    });
    resumeButton.on('pointerout', () => {
      resumeButton.setFillStyle(0x2e3440).setStrokeStyle(3, 0x2e3440);
      resumeText.setColor('#eceff4');
    });
    resumeButton.on('pointerup', () => {
      this.resumeGame();
    });

    menuButton.on('pointerover', () => {
      menuButton.setFillStyle(0xffffff).setStrokeStyle(3, 0xffffff);
      menuText.setColor('#2e3440');
    });
    menuButton.on('pointerout', () => {
      menuButton.setFillStyle(0x2e3440).setStrokeStyle(3, 0x2e3440);
      menuText.setColor('#eceff4');
    });
    menuButton.on('pointerup', () => {
      pauseSpeedrunTimer();
      abandonSpeedrun();
      this.physics.world.resume();
      this.anims.resumeAll();
      this.scene.start(KEY.SCENE.START_SCREEN);
    });
  }

  private resumeGame() {
    this.isPaused = false;
    resumeSpeedrunTimer();
    resumeSpeedrunLevelTimer();
    this.physics.world.resume();
    this.anims.resumeAll();
    this.pauseOverlayObjects.forEach((gameObject) => {
      gameObject.destroy();
    });
    this.pauseOverlayObjects = [];
  }

  private getDefaultSpawn(map: Phaser.Tilemaps.Tilemap): {
    x: number;
    y: number;
  } {
    const spawnPoint = map.findObject(
      TILEMAP_LAYER.OBJECTS,
      ({ name }) => name === TILEMAP_OBJECT.SPAWN_POINT,
    );
    if (spawnPoint?.x !== undefined && spawnPoint.y !== undefined) {
      return { x: spawnPoint.x, y: spawnPoint.y };
    }
    return { x: 160, y: 192 };
  }

  private updateEnemyStomp() {
    if (this.player.body.velocity.y < 0) {
      return;
    }

    const flyEnemy = this.flyEnemies.find(
      (enemy) =>
        enemy.active &&
        this.player.body.bottom <= enemy.body.bottom - 8 &&
        Phaser.Geom.Intersects.RectangleToRectangle(
          this.player.getBounds(),
          enemy.getBounds(),
        ),
    );
    const spider = this.spiders.find(
      (enemy) =>
        enemy.active &&
        this.player.body.bottom <= enemy.body.bottom - 8 &&
        Phaser.Geom.Intersects.RectangleToRectangle(
          this.player.getBounds(),
          enemy.getBounds(),
        ),
    );
    const enemy = flyEnemy ?? spider;

    if (enemy) {
      this.player.stomp();
      enemy.defeat();
      this.flyEnemies = this.flyEnemies.filter((enemy) => enemy.active);
      this.spiders = this.spiders.filter((enemy) => enemy.active);
      this.checkLevel6Completion();
    }
  }

  private hasDefeatedAllEnemies(): boolean {
    return (
      this.mouseEnemies.every((enemy) => !enemy.active) &&
      this.flyEnemies.every((enemy) => !enemy.active) &&
      this.spiders.every((enemy) => !enemy.active)
    );
  }

  private checkLevel6Completion() {
    if (this.isGameComplete) {
      return;
    }

    const currentLevel = getActiveLevel();
    if (
      currentLevel &&
      isLevelName(currentLevel.name, FINAL_LEVEL) &&
      this.hasDefeatedAllEnemies()
    ) {
      finishSpeedrunTimer();
      this.startCageRescue(currentLevel.name);
    }
  }

  private startCageRescue(currentLevelName: string) {
    if (this.isRescuePlaying) {
      return;
    }
    this.isRescuePlaying = true;
    this.time.delayedCall(1000, () => {
      this.player.freeze();

      if (!this.anims.exists(CAGE_RESCUE_ANIMATION)) {
        this.anims.create({
          key: CAGE_RESCUE_ANIMATION,
          frames: this.anims.generateFrameNumbers(KEY.SPRITESHEET.CAGE_RESCUE, {
            start: 0,
            end: 3,
          }),
          frameRate: 4,
          repeat: 0,
        });
      }

      if (this.plainCageObjects.length === 0) {
        this.completeGame(currentLevelName);
        return;
      }

      this.plainCageObjects.forEach((plainCage) => plainCage.destroy());
      this.plainCageObjects = [];

      const overlay = this.add
        .rectangle(600, 300, 1200, 600, 0x1d212d, 0.92)
        .setScrollFactor(0)
        .setDepth(300);
      const panel = this.add
        .rectangle(600, 300, 520, 420, 0x2e3440)
        .setStrokeStyle(6, 0xebcb8b)
        .setScrollFactor(0)
        .setDepth(301);
      const title = this.add
        .text(600, 155, 'MAMA BEFREIT!', {
          fontFamily: 'monospace',
          fontSize: '38px',
          color: '#ebcb8b',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(302);
      const rescueCage = this.add
        .sprite(600, 300, KEY.SPRITESHEET.CAGE_RESCUE)
        .setOrigin(0.5)
        .setScale(4)
        .setScrollFactor(0)
        .setDepth(303);

      rescueCage.once(
        Phaser.Animations.Events.ANIMATION_COMPLETE_KEY + CAGE_RESCUE_ANIMATION,
        () => {
          this.time.delayedCall(1000, () => {
            overlay.destroy();
            panel.destroy();
            title.destroy();
            rescueCage.destroy();
            this.completeGame(currentLevelName);
          });
        },
        this,
      );
      rescueCage.play(CAGE_RESCUE_ANIMATION);
    });
  }

  private completeGame(currentLevelName: string) {
    this.isGameComplete = true;
    markLevelCompleted(currentLevelName);
    unlockSpeedrunMode();
    const mamaUnlocked = hasCollectedAllGameSecrets();
    if (mamaUnlocked) {
      localStorage.setItem(MAMA_UNLOCKED_KEY, 'true');
    }
    this.player.markAttackHit();
    this.player.freeze();

    this.add
      .rectangle(600, 300, 1200, 600, 0x1d212d, 0.92)
      .setScrollFactor(0)
      .setDepth(300);
    this.add
      .image(600, 220, KEY.IMAGE.MAMA)
      .setDisplaySize(360, 360)
      .setScrollFactor(0)
      .setDepth(301);
    this.add
      .rectangle(600, 500, 760, 120, 0xffffff)
      .setStrokeStyle(5, 0xebcb8b)
      .setScrollFactor(0)
      .setDepth(302);
    this.add
      .text(600, 500, MAMA_DIALOGUE, {
        fontFamily: 'monospace',
        fontSize: '24px',
        color: '#1d212d',
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: 700 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(303);

    const returnButton = this.add
      .rectangle(1080, 520, 64, 64, 0x5e81ac)
      .setStrokeStyle(4, 0xeceff4)
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(304);
    const returnArrow = this.add
      .text(1080, 520, '\u2192', {
        fontFamily: 'monospace',
        fontSize: '42px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(305);

    returnButton.on('pointerover', () => returnButton.setFillStyle(0x81a1c1));
    returnButton.on('pointerout', () => returnButton.setFillStyle(0x5e81ac));
    returnButton.on('pointerup', () => {
      returnArrow.destroy();
      pauseSpeedrunTimer();
      this.scene.start(KEY.SCENE.START_SCREEN);
    });
  }

  private showAntonDialogue() {
    if (!this.antonDialogue) {
      return;
    }

    if (this.antonDialogue.visible) {
      return;
    }

    this.antonHitCount += 1;
    this.antonDialogue.setText(
      this.antonHitCount >= 3 ? ANTON_ANGRY_DIALOGUE : ANTON_DIALOGUE,
    );
    this.antonDialogue.setVisible(true);
    this.antonDialogueTimer?.remove(false);
    this.antonDialogueTimer = this.time.delayedCall(
      ANTON_DIALOGUE_DURATION_MS,
      () => this.antonDialogue?.setVisible(false),
    );
  }

  private updateLantern() {
    if (this.isGameComplete) {
      return;
    }

    const attackHitbox = this.player.getAttackHitbox();
    if (!attackHitbox) {
      return;
    }

    const hitLantern = this.lanternBounds.some((lantern) =>
      Phaser.Geom.Intersects.RectangleToRectangle(attackHitbox, lantern),
    );
    if (!hitLantern) {
      return;
    }

    const currentLevel = getActiveLevel();
    if (
      currentLevel &&
      isLevelName(currentLevel.name, FINAL_LEVEL) &&
      !this.hasDefeatedAllEnemies()
    ) {
      return;
    }

    const nextLevel = currentLevel ? getNextLevel(currentLevel.name) : null;
    if (currentLevel) {
      markLevelCompleted(currentLevel.name);
      finishSpeedrunLevel(currentLevel.name);
    }
    if (!nextLevel) {
      this.add
        .text(
          this.cameras.main.scrollX + 600,
          this.cameras.main.scrollY + 300,
          'Alle Level geschafft!',
          {
            fontFamily: 'monospace',
            fontSize: '32px',
            color: '#ffffff',
            fontStyle: 'bold',
            backgroundColor: '#1d212d',
            padding: { x: 12, y: 8 },
          },
        )
        .setOrigin(0.5)
        .setDepth(100);
      this.player.markAttackHit();
      return;
    }

    this.isLevelTransitioning = true;
    this.player.markAttackHit();
    this.player.freeze();
    this.cameras.main.fade(250, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      selectLevel(nextLevel.name);
      this.scene.restart();
    });
  }

  private updatePlayerAttack() {
    const attackHitbox = this.player.getAttackHitbox();
    if (!attackHitbox) {
      return;
    }

    const currentLevel = getActiveLevel();
    if (currentLevel) {
      const secretTile = this.groundLayer
        .getTilesWithinShape(attackHitbox)
        .find((tile) => tile.index === TILE.SECRET);
      if (secretTile) {
        markSecretCollected(currentLevel.name, secretTile.x, secretTile.y);
        this.groundLayer.removeTileAt(secretTile.x, secretTile.y);
        this.player.markAttackHit();
        return;
      }

      const unlockTile = this.groundLayer
        .getTilesWithinShape(attackHitbox)
        .find((tile) => tile.index === TILE.UNLOCK);
      if (unlockTile) {
        if (isLevelName(currentLevel.name, 2)) {
          localStorage.setItem(MORTY_UNLOCKED_KEY, 'true');
          this.groundLayer.removeTileAt(unlockTile.x, unlockTile.y);
          this.player.markAttackHit();
          this.showCharacterUnlock('Morty', KEY.SPRITESHEET.PLAYER_GRAY_CAT);
        } else if (isLevelName(currentLevel.name, 4)) {
          localStorage.setItem(LUCY_UNLOCKED_KEY, 'true');
          this.groundLayer.removeTileAt(unlockTile.x, unlockTile.y);
          this.player.markAttackHit();
          this.showCharacterUnlock('Lucy', KEY.SPRITESHEET.PLAYER_BLACK_CAT);
        } else {
          this.groundLayer.removeTileAt(unlockTile.x, unlockTile.y);
          this.player.markAttackHit();
        }
        return;
      }
    }

    if (
      this.antonImage?.active &&
      Phaser.Geom.Intersects.RectangleToRectangle(
        attackHitbox,
        this.antonImage.getBounds(),
      )
    ) {
      this.player.markAttackHit();
      this.showAntonDialogue();
      return;
    }

    const mouseEnemy = this.mouseEnemies.find(
      (enemy) =>
        enemy.active &&
        Phaser.Geom.Intersects.RectangleToRectangle(
          attackHitbox,
          enemy.getBounds(),
        ),
    );

    const flyEnemy = this.flyEnemies.find(
      (enemy) =>
        enemy.active &&
        Phaser.Geom.Intersects.RectangleToRectangle(
          attackHitbox,
          enemy.getBounds(),
        ),
    );
    const spider = this.spiders.find(
      (enemy) =>
        enemy.active &&
        Phaser.Geom.Intersects.RectangleToRectangle(
          attackHitbox,
          enemy.getBounds(),
        ),
    );
    if (mouseEnemy) {
      this.player.markAttackHit();
      mouseEnemy.defeat();
      this.mouseEnemies = this.mouseEnemies.filter((mouse) => mouse.active);
      this.checkLevel6Completion();
    } else if (flyEnemy) {
      this.player.markAttackHit();
      flyEnemy.defeat();
      this.flyEnemies = this.flyEnemies.filter((fly) => fly.active);
      this.checkLevel6Completion();
    } else if (spider) {
      this.player.markAttackHit();
      spider.defeat();
      this.spiders = this.spiders.filter((enemy) => enemy.active);
      this.checkLevel6Completion();
    }
  }

  private showCharacterUnlock(characterName: string, texture: string) {
    this.isUnlockCelebrating = true;
    this.player.setVelocity(0, 0);
    this.player.freeze();

    const overlay = this.add
      .rectangle(600, 300, 1200, 600, 0x1d212d, 0.92)
      .setScrollFactor(0)
      .setDepth(300)
      .setAlpha(0);

    const panel = this.add
      .rectangle(600, 300, 520, 420, 0x2e3440)
      .setStrokeStyle(6, 0xebcb8b)
      .setScrollFactor(0)
      .setDepth(301)
      .setScale(0.8)
      .setAlpha(0);

    const title = this.add
      .text(600, 155, 'KATZE BEFREIT!', {
        fontFamily: 'monospace',
        fontSize: '38px',
        color: '#ebcb8b',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(302)
      .setAlpha(0);

    const cat = this.add
      .sprite(600, 275, texture, 0)
      .setOrigin(0.5)
      .setScale(0.2)
      .setScrollFactor(0)
      .setDepth(303)
      .setAlpha(0);

    const message = this.add
      .text(600, 430, `Du hast ${characterName} befreit.`, {
        fontFamily: 'monospace',
        fontSize: '30px',
        color: '#eceff4',
        fontStyle: 'bold',
        align: 'center',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(302)
      .setAlpha(0);

    const okButton = this.add
      .rectangle(600, 500, 220, 58, 0x5e81ac)
      .setStrokeStyle(4, 0xeceff4)
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(302)
      .setAlpha(0);
    const okText = this.add
      .text(600, 500, 'HUHU', {
        fontFamily: 'monospace',
        fontSize: '28px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(303)
      .setAlpha(0);

    const celebrationObjects: Phaser.GameObjects.GameObject[] = [
      overlay,
      panel,
      title,
      cat,
      message,
      okButton,
      okText,
    ];

    this.tweens.add({
      targets: overlay,
      alpha: 1,
      duration: 220,
    });
    this.tweens.add({
      targets: panel,
      alpha: 1,
      scale: 1,
      duration: 450,
      ease: 'Back.Out',
    });
    this.tweens.add({
      targets: title,
      alpha: 1,
      y: 165,
      duration: 350,
      delay: 180,
      ease: 'Back.Out',
    });
    this.tweens.add({
      targets: cat,
      alpha: 1,
      scale: 4,
      y: 265,
      angle: 360,
      duration: 850,
      delay: 200,
      ease: 'Back.Out',
    });
    this.tweens.add({
      targets: message,
      alpha: 1,
      y: 420,
      duration: 400,
      delay: 700,
      ease: 'Cubic.Out',
    });
    this.tweens.add({
      targets: [okButton, okText],
      alpha: 1,
      duration: 300,
      delay: 900,
      ease: 'Cubic.Out',
    });

    okButton.on('pointerover', () => {
      okButton.setFillStyle(0x81a1c1);
    });
    okButton.on('pointerout', () => {
      okButton.setFillStyle(0x5e81ac);
    });
    okButton.on('pointerup', () => {
      celebrationObjects.forEach((object) => {
        object.destroy();
      });
      this.isUnlockCelebrating = false;
      this.player.body.moves = true;
    });

    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2;
      const sparkle = this.add
        .circle(600, 275, 5, index % 2 === 0 ? 0xebcb8b : 0x81a1c1)
        .setScrollFactor(0)
        .setDepth(304)
        .setAlpha(0);
      celebrationObjects.push(sparkle);

      this.tweens.add({
        targets: sparkle,
        alpha: { from: 1, to: 0 },
        x: 600 + Math.cos(angle) * 170,
        y: 275 + Math.sin(angle) * 120,
        scale: { from: 0.2, to: 1.2 },
        duration: 900,
        delay: 500,
        ease: 'Cubic.Out',
      });
    }
  }
}
