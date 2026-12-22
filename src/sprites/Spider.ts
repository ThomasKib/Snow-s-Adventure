import Phaser from 'phaser';

import { KEY } from '../constants';

const ANIMATION = {
  PREPARE: 'SPIDER_PREPARE',
  FALL: 'SPIDER_FALL',
  CRAWL: 'SPIDER_CRAWL',
} as const;

const TRIGGER_X_RANGE = 24;
const TRIGGER_BELOW_OFFSET = 8;
const PRE_FALL_SHAKE_MS = 150;
const CRAWL_SPEED = 45;
const CORNER_TURN_COOLDOWN_MS = 700;
const PREPARE_FRAME_RATE = 14;
const FALL_FRAME_RATE = 10;
const CRAWL_FRAME_RATE = 8;
const SURFACE_PROBE_DISTANCE = 12;
const CORNER_PROBE_DISTANCE = 16;
const SURFACE_NORMAL_DISTANCE = 8;
const CRAWL_HITBOX_WIDTH = 20;
const CRAWL_HITBOX_HEIGHT = 12;
const FALL_HITBOX_WIDTH = 20;
const FALL_HITBOX_HEIGHT = 28;
const FALL_HITBOX_OFFSET_X = 6;
const FALL_HITBOX_OFFSET_Y = 2;
const ROTATED_HITBOX_WIDTH = 12;
const ROTATED_HITBOX_HEIGHT = 20;
const CRAWL_HORIZONTAL_OFFSET_X = 6;
const CRAWL_FLOOR_OFFSET_Y = 18.4;
const CRAWL_CEILING_OFFSET_Y = 30.4;
const ROTATED_WALL_OFFSET_Y = 20.4;
const ROTATED_LEFT_WALL_OFFSET_X = 4;
const ROTATED_RIGHT_WALL_OFFSET_X = 16;

interface Direction {
  x: number;
  y: number;
}

type State = 'hanging' | 'preparing' | 'falling' | 'crawling';

export class Spider extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  private readonly groundLayer: Phaser.Tilemaps.TilemapLayer;
  private spiderState: State = 'hanging';
  private prepareStartedAt = 0;
  private nextCornerCheckAt = 0;
  private surfaceNormal: Direction = { x: 0, y: -1 };
  private tangent: Direction = { x: 1, y: 0 };

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    groundLayer: Phaser.Tilemaps.TilemapLayer,
  ) {
    super(scene, x, y, KEY.SPRITESHEET.SPIDER_ENEMY, 0);

    this.groundLayer = groundLayer;
    this.setOrigin(0.5, 0.5);
    scene.add.existing(this);
    scene.physics.world.enable(this);

    this.setSize(CRAWL_HITBOX_WIDTH, CRAWL_HITBOX_HEIGHT).setOffset(6, 0);
    this.body.setAllowGravity(false);
    this.body.moves = false;
    this.setFrame(0);
  }

  static createAnimations(scene: Phaser.Scene) {
    const anims = scene.anims;

    if (!anims.exists(ANIMATION.PREPARE)) {
      anims.create({
        key: ANIMATION.PREPARE,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.SPIDER_ENEMY, {
          start: 7,
          end: 8,
        }),
        frameRate: PREPARE_FRAME_RATE,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.FALL)) {
      anims.create({
        key: ANIMATION.FALL,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.SPIDER_ENEMY, {
          start: 9,
          end: 10,
        }),
        frameRate: FALL_FRAME_RATE,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.CRAWL)) {
      anims.create({
        key: ANIMATION.CRAWL,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.SPIDER_ENEMY, {
          start: 11,
          end: 13,
        }),
        frameRate: CRAWL_FRAME_RATE,
        repeat: -1,
      });
    }
  }

  update(player: Phaser.Physics.Arcade.Sprite, delta: number) {
    const now = this.scene.time.now;

    if (this.spiderState === 'hanging') {
      if (
        Math.abs(player.x - this.x) <= TRIGGER_X_RANGE &&
        player.y >= this.y + TRIGGER_BELOW_OFFSET
      ) {
        this.spiderState = 'preparing';
        this.prepareStartedAt = now;
        this.anims.play(ANIMATION.PREPARE, true);
      }
    } else if (this.spiderState === 'preparing') {
      if (now - this.prepareStartedAt >= PRE_FALL_SHAKE_MS) {
        this.spiderState = 'falling';
        this.setSize(FALL_HITBOX_WIDTH, FALL_HITBOX_HEIGHT).setOffset(
          FALL_HITBOX_OFFSET_X,
          FALL_HITBOX_OFFSET_Y,
        );
        this.body.moves = true;
        this.body.setAllowGravity(true);
        this.anims.play(ANIMATION.FALL, true);
      }
    } else if (this.spiderState === 'falling') {
      if (this.body.blocked.down || this.body.touching.down) {
        this.startCrawling(player);
      }
    } else {
      this.crawl(delta);
    }
  }

  defeat() {
    this.destroy();
  }

  private startCrawling(player: Phaser.Physics.Arcade.Sprite) {
    this.spiderState = 'crawling';
    const footY = this.body.bottom;
    this.body.setVelocity(0, 0);
    this.body.setAllowGravity(false);

    this.setOrigin(0.5, 0.95);
    this.setPosition(this.x, footY);

    this.surfaceNormal = { x: 0, y: -1 };
    const direction = player.x < this.x ? -1 : 1;
    this.tangent = { x: direction, y: 0 };
    this.setAngle(0);
    this.setFlipX(direction < 0);
    this.body.moves = false;
    this.setCrawlHitbox();
    this.body.updateFromGameObject();
    this.anims.play(ANIMATION.CRAWL, true);
  }

  private crawl(delta: number) {
    const { x, y } = this;
    const normal = this.surfaceNormal;
    const tangent = this.tangent;

    if (this.scene.time.now >= this.nextCornerCheckAt) {
      // Tile-Abfragen halten den Fußpunkt an der Fläche und führen ihn um Ecken.
      const wallAhead = this.isSolidAt(
        x +
          tangent.x * SURFACE_PROBE_DISTANCE +
          normal.x * SURFACE_NORMAL_DISTANCE,
        y +
          tangent.y * SURFACE_PROBE_DISTANCE +
          normal.y * SURFACE_NORMAL_DISTANCE,
      );

      if (wallAhead) {
        this.changeSurface({ x: -tangent.x, y: -tangent.y }, normal);
      } else {
        const supportAhead = this.isSolidAt(
          x +
            tangent.x * SURFACE_PROBE_DISTANCE -
            normal.x * SURFACE_NORMAL_DISTANCE,
          y +
            tangent.y * SURFACE_PROBE_DISTANCE -
            normal.y * SURFACE_NORMAL_DISTANCE,
        );

        if (!supportAhead) {
          const nextNormal = tangent;
          const nextTangent = { x: -normal.x, y: -normal.y };
          const nextSupport = this.isSolidAt(
            x +
              nextTangent.x * CORNER_PROBE_DISTANCE -
              nextNormal.x * CORNER_PROBE_DISTANCE,
            y +
              nextTangent.y * CORNER_PROBE_DISTANCE -
              nextNormal.y * CORNER_PROBE_DISTANCE,
          );

          if (nextSupport) {
            this.changeSurface(nextNormal, nextTangent);
          } else {
            return;
          }
        }
      }
    }

    const distance = (CRAWL_SPEED * delta) / 1000;
    this.setPosition(
      this.x + this.tangent.x * distance,
      this.y + this.tangent.y * distance,
    );
    this.body.updateFromGameObject();
  }

  private changeSurface(normal: Direction, tangent: Direction) {
    this.snapToNextTileEdge();
    this.surfaceNormal = normal;
    this.tangent = tangent;
    this.nextCornerCheckAt = this.scene.time.now + CORNER_TURN_COOLDOWN_MS;

    const angle =
      normal.y < 0 ? 0 : normal.x < 0 ? 270 : normal.y > 0 ? 180 : 90;
    this.setAngle(angle);
    this.setFlipX(tangent.x < 0);
    this.setCrawlHitbox();
  }

  private snapToNextTileEdge() {
    if (this.tangent.x !== 0) {
      const tileX = this.groundLayer.worldToTileX(this.x, true);
      const edgeX = tileX + (this.tangent.x > 0 ? 1 : 0);
      this.setX(this.groundLayer.tileToWorldX(edgeX));
    } else {
      const tileY = this.groundLayer.worldToTileY(this.y, true);
      const edgeY = tileY + (this.tangent.y > 0 ? 1 : 0);
      this.setY(this.groundLayer.tileToWorldY(edgeY));
    }
  }

  private setCrawlHitbox() {
    const isVertical = this.surfaceNormal.x !== 0;
    if (isVertical) {
      this.setSize(ROTATED_HITBOX_WIDTH, ROTATED_HITBOX_HEIGHT).setOffset(
        this.surfaceNormal.x > 0
          ? ROTATED_RIGHT_WALL_OFFSET_X
          : ROTATED_LEFT_WALL_OFFSET_X,
        ROTATED_WALL_OFFSET_Y,
      );
    } else {
      this.setSize(CRAWL_HITBOX_WIDTH, CRAWL_HITBOX_HEIGHT).setOffset(
        CRAWL_HORIZONTAL_OFFSET_X,
        this.surfaceNormal.y < 0
          ? CRAWL_FLOOR_OFFSET_Y
          : CRAWL_CEILING_OFFSET_Y,
      );
    }
  }

  private isSolidAt(x: number, y: number) {
    return this.groundLayer.getTileAtWorldXY(x, y, true)?.collides ?? false;
  }
}
