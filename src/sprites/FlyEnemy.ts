import Phaser from 'phaser';

import { KEY } from '../constants';

const ANIMATION = {
  HOVER_PINK: 'FLY_HOVER_PINK',
  HOVER_ORANGE: 'FLY_HOVER_ORANGE',
  HOVER_RED: 'FLY_HOVER_RED',
  DASH_RED: 'FLY_DASH_RED',
  RETURN_RED: 'FLY_RETURN_RED',
} as const;

const DETECT_DISTANCE = 180;
const CHARGE_DURATION = 2100;
const DASH_SPEED = 520;
const DASH_DURATION = 260;
const COOLDOWN = 1200;

type State = 'hover' | 'charging' | 'dash' | 'landed';

export class FlyEnemy extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  private anchorX: number;
  private anchorY: number;
  private enemyState: State = 'hover';
  private chargeStartedAt = 0;
  private dashEndTime = 0;
  private rechargeAt = 0;
  private dashDirection = { x: 1, y: 0 };

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, KEY.SPRITESHEET.FLY_ENEMY);

    this.anchorX = x;
    this.anchorY = y;
    this.createAnimations();
    scene.add.existing(this);
    scene.physics.world.enable(this);

    this.body.setAllowGravity(false);
    this.setMaxVelocity(DASH_SPEED, DASH_SPEED).setSize(20, 20).setOffset(6, 6);
  }

  private createAnimations() {
    const anims = this.scene.anims;

    if (!anims.exists(ANIMATION.HOVER_PINK)) {
      anims.create({
        key: ANIMATION.HOVER_PINK,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.FLY_ENEMY, {
          frames: [0, 1, 2],
        }),
        frameRate: 10,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.HOVER_ORANGE)) {
      anims.create({
        key: ANIMATION.HOVER_ORANGE,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.FLY_ENEMY, {
          frames: [8, 9, 10],
        }),
        frameRate: 12,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.HOVER_RED)) {
      anims.create({
        key: ANIMATION.HOVER_RED,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.FLY_ENEMY, {
          frames: [16, 17, 18],
        }),
        frameRate: 15,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.DASH_RED)) {
      anims.create({
        key: ANIMATION.DASH_RED,
        frames: anims.generateFrameNumbers(KEY.SPRITESHEET.FLY_ENEMY, {
          frames: [19, 20, 21, 22],
        }),
        frameRate: 16,
        repeat: -1,
      });
    }

    if (!anims.exists(ANIMATION.RETURN_RED)) {
      anims.create({
        key: ANIMATION.RETURN_RED,
        frames: [{ key: KEY.SPRITESHEET.FLY_ENEMY, frame: 23 }],
        frameRate: 1,
        repeat: -1,
      });
    }
  }

  update(player: Phaser.Physics.Arcade.Sprite) {
    const now = this.scene.time.now;

    if (this.enemyState === 'hover') {
      this.setVelocity(0, 0);
      this.setPosition(this.anchorX, this.anchorY + Math.sin(now / 250) * 4);
      this.setFlipX(false);

      if (
        now >= this.rechargeAt &&
        Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) <=
          DETECT_DISTANCE
      ) {
        this.enemyState = 'charging';
        this.chargeStartedAt = now;
      } else {
        this.anims.play(ANIMATION.HOVER_PINK, true);
      }
    } else if (this.enemyState === 'charging') {
      const chargeElapsed = now - this.chargeStartedAt;
      const chargeRatio = chargeElapsed / CHARGE_DURATION;

      if (
        Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) >
        DETECT_DISTANCE * 1.35
      ) {
        this.enemyState = 'hover';
        this.rechargeAt = now + COOLDOWN;
      } else if (chargeElapsed >= CHARGE_DURATION) {
        const offsetX = player.x - this.x;
        const offsetY = player.y - this.y;
        const magnitude = Math.hypot(offsetX, offsetY);

        this.dashDirection =
          magnitude > 0
            ? { x: offsetX / magnitude, y: offsetY / magnitude }
            : { x: 1, y: 0 };
        this.setFlipX(this.dashDirection.x < 0);
        this.enemyState = 'dash';
        this.dashEndTime = now + DASH_DURATION;
        this.setVelocity(
          this.dashDirection.x * DASH_SPEED,
          this.dashDirection.y * DASH_SPEED,
        );
      } else {
        this.setVelocity(0, 0);
        if (chargeRatio < 1 / 3) {
          this.anims.play(ANIMATION.HOVER_PINK, true);
        } else if (chargeRatio < 2 / 3) {
          this.anims.play(ANIMATION.HOVER_ORANGE, true);
        } else {
          this.anims.play(ANIMATION.HOVER_RED, true);
        }
      }
    } else if (this.enemyState === 'dash') {
      if (now >= this.dashEndTime) {
        this.anchorX = this.x;
        this.anchorY = this.y;
        this.setVelocity(0, 0);
        this.enemyState = 'landed';
        this.rechargeAt = now + COOLDOWN;
      } else {
        this.setVelocity(
          this.dashDirection.x * DASH_SPEED,
          this.dashDirection.y * DASH_SPEED,
        );
        this.anims.play(ANIMATION.DASH_RED, true);
      }
    } else if (this.enemyState === 'landed') {
      this.setVelocity(0, 0);
      this.setPosition(this.anchorX, this.anchorY);
      this.anims.play(ANIMATION.HOVER_RED, true);

      if (
        now >= this.rechargeAt &&
        Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) <=
          DETECT_DISTANCE
      ) {
        this.enemyState = 'charging';
        this.chargeStartedAt = now;
      }
    }
  }

  defeat() {
    this.destroy();
  }
}
