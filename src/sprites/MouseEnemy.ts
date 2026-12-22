import Phaser from 'phaser';

import { KEY } from '../constants';

const ANIMATION = {
  WALK: 'MOUSE_WALK',
  JUMP: 'MOUSE_JUMP',
} as const;

const PATROL_DISTANCE = 64;
const WALK_SPEED = 45;
const JUMP_SPEED_X = 120;
const JUMP_SPEED_Y = 220;
const MIN_JUMP_INTERVAL = 1600;
const MAX_JUMP_INTERVAL = 2600;
const EDGE_PROBE_DISTANCE = 14;
const EDGE_PROBE_BELOW_FEET = 4;

export class MouseEnemy extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  private readonly groundLayer: Phaser.Tilemaps.TilemapLayer;
  private readonly leftLimit: number;
  private readonly rightLimit: number;
  private direction = 1;
  private nextJumpTime: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    groundLayer: Phaser.Tilemaps.TilemapLayer,
  ) {
    super(scene, x, y, KEY.SPRITESHEET.MOUSE_ENEMY);

    this.groundLayer = groundLayer;
    this.createAnimations();
    scene.add.existing(this);
    scene.physics.world.enable(this);

    this.setSize(20, 16)
      .setOffset(6, 14)
      .setMaxVelocity(JUMP_SPEED_X, JUMP_SPEED_Y);

    this.leftLimit = x - PATROL_DISTANCE;
    this.rightLimit = x + PATROL_DISTANCE;
    this.nextJumpTime =
      scene.time.now +
      Phaser.Math.Between(MIN_JUMP_INTERVAL, MAX_JUMP_INTERVAL);
  }

  private createAnimations() {
    const anims = this.scene.anims;

    if (!anims.exists(ANIMATION.WALK)) {
      anims.create({
        key: ANIMATION.WALK,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.MOUSE_ENEMY, {
          start: 0,
          end: 2,
        }),
        frameRate: 8,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.JUMP)) {
      anims.create({
        key: ANIMATION.JUMP,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.MOUSE_ENEMY, {
          start: 3,
          end: 6,
        }),
        frameRate: 12,
        repeat: -1,
      });
    }
  }

  update() {
    if (this.body.blocked.left || this.x <= this.leftLimit) {
      this.direction = 1;
    } else if (this.body.blocked.right || this.x >= this.rightLimit) {
      this.direction = -1;
    }

    this.setFlipX(this.direction < 0);

    const isGrounded = this.body.blocked.down && this.body.velocity.y >= 0;
    const hasGroundAhead = this.hasGroundAhead();
    if (isGrounded && !hasGroundAhead) {
      this.direction *= -1;
      this.setFlipX(this.direction < 0);
    }

    this.setVelocityX(this.direction * WALK_SPEED);

    if (
      isGrounded &&
      hasGroundAhead &&
      this.scene.time.now >= this.nextJumpTime
    ) {
      this.setVelocityX(this.direction * JUMP_SPEED_X);
      this.setVelocityY(-JUMP_SPEED_Y);
      this.nextJumpTime =
        this.scene.time.now +
        Phaser.Math.Between(MIN_JUMP_INTERVAL, MAX_JUMP_INTERVAL);
    }

    this.anims.play(isGrounded ? ANIMATION.WALK : ANIMATION.JUMP, true);
  }

  defeat() {
    this.destroy();
  }

  private hasGroundAhead(): boolean {
    const probeX =
      this.body.center.x +
      this.direction * (this.body.width / 2 + EDGE_PROBE_DISTANCE);
    const probeY = this.body.bottom + EDGE_PROBE_BELOW_FEET;

    return (
      this.groundLayer.getTileAtWorldXY(probeX, probeY, true)?.collides ?? false
    );
  }
}
