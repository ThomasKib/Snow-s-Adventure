import Phaser from 'phaser';

import { KEY } from '../constants';

const ANIMATION = {
  IDLE: 'IDLE',
  PUNCH: 'PUNCH',
  RUN: 'RUN',
  DASH: 'DASH',
};

const PUNCH_DURATION = 250;
const PUNCH_COOLDOWN = 350;
const DASH_DURATION = 350;
const DASH_SPEED = 550;
const MAX_VERTICAL_SPEED = 400;

type Cursors = Record<
  'w' | 'a' | 's' | 'd' | 'up' | 'left' | 'down' | 'right' | 'space' | 'shift',
  Phaser.Input.Keyboard.Key
>;

export class Player extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;
  private readonly textureKey: string;
  private cursors: Cursors;
  private jumpsRemaining = 2;
  private lastPunchTime = -PUNCH_COOLDOWN;
  private punchHitConsumed = true;
  private dashAvailable = true;
  private dashEndTime = 0;
  private dashDirection = { x: 1, y: 0 };
  private wasGrounded = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string = KEY.SPRITESHEET.PLAYER,
    frame = 0,
  ) {
    super(scene, x, y, texture, frame);
    this.textureKey = texture;

    // Add cursor keys
    this.cursors = this.createCursorKeys();

    // Create sprite animations
    this.createAnimations();

    // Enable sprite physics
    this.enablePhysics();
  }

  private enablePhysics() {
    // Enable physics for the sprite
    this.scene.physics.world.enable(this);

    // Create the physics-based sprite that we will move around and animate
    this.setDrag(1000, 0)
      .setMaxVelocity(DASH_SPEED, MAX_VERTICAL_SPEED)
      .setSize(18, 24)
      .setOffset(7, 9);

    // Add the sprite to the scene
    this.scene.add.existing(this);
  }

  private createCursorKeys() {
    return this.scene.input.keyboard!.addKeys(
      'w,a,s,d,up,left,down,right,space,shift',
    ) as Cursors;
  }

  private createAnimations() {
    // Create the animations we need from the player spritesheet
    const anims = this.scene.anims;
    const idleKey = `${this.textureKey}_${ANIMATION.IDLE}`;
    const runKey = `${this.textureKey}_${ANIMATION.RUN}`;
    const punchKey = `${this.textureKey}_${ANIMATION.PUNCH}`;
    const dashKey = `${this.textureKey}_${ANIMATION.DASH}`;

    if (!anims.exists(idleKey)) {
      anims.create({
        key: idleKey,
        frames: anims.generateFrameNumbers(this.textureKey, {
          start: 0,
          end: 3,
        }),
        frameRate: 3,
        repeat: -1,
      });
    }

    if (!anims.exists(runKey)) {
      anims.create({
        key: runKey,
        frames: anims.generateFrameNumbers(this.textureKey, {
          start: 8,
          end: 15,
        }),
        frameRate: 12,
        repeat: -1,
      });
    }

    if (!anims.exists(punchKey)) {
      anims.create({
        key: punchKey,
        frames: anims.generateFrameNumbers(this.textureKey, {
          start: 24,
          end: 26,
        }),
        frameRate: 12,
        repeat: 0,
      });
    }

    if (!anims.exists(dashKey)) {
      anims.create({
        key: dashKey,
        frames: anims.generateFrameNumbers(this.textureKey, {
          start: 16,
          end: 23,
        }),
        frameRate: 24,
        repeat: 0,
      });
    }
  }

  freeze() {
    this.body.moves = false;
  }

  stomp() {
    this.setVelocityY(-420);
    this.jumpsRemaining = 1;
  }

  update() {
    const now = this.scene.time.now;
    const isDashing = now < this.dashEndTime;
    const isGrounded = this.body.blocked.down && this.body.velocity.y >= 0;

    if (isGrounded && !this.wasGrounded) {
      this.jumpsRemaining = 2;
      this.dashAvailable = true;
    }
    this.wasGrounded = isGrounded;

    if (!isDashing) {
      const acceleration = isGrounded ? 600 : 200;

      // Apply horizontal acceleration when left or right are applied
      switch (true) {
        case this.cursors.left.isDown:
        case this.cursors.a.isDown:
          // No need to have a separate set of graphics for running to the left & to the right
          // Instead we can just mirror the sprite
          this.setFlipX(true);
          this.setAccelerationX(-acceleration);
          break;

        case this.cursors.right.isDown:
        case this.cursors.d.isDown:
          this.setFlipX(false);
          this.setAccelerationX(acceleration);
          break;

        default:
          this.setAccelerationX(0);
      }
    }

    const upJustPressed = Phaser.Input.Keyboard.JustDown(this.cursors.up);
    const wJustPressed = Phaser.Input.Keyboard.JustDown(this.cursors.w);
    const dashJustPressed = Phaser.Input.Keyboard.JustDown(this.cursors.shift);
    const isStartingDash = dashJustPressed && this.dashAvailable && !isDashing;

    if ((upJustPressed || wJustPressed) && !isDashing && !isStartingDash) {
      const wallJumpDirection = !this.body.blocked.down
        ? this.body.blocked.left
          ? 1
          : this.body.blocked.right
            ? -1
            : 0
        : 0;

      if (wallJumpDirection !== 0) {
        this.setVelocity(300 * wallJumpDirection, -500);
        this.dashAvailable = true;
      } else if (this.jumpsRemaining > 0) {
        this.setVelocityY(-500);
        this.jumpsRemaining -= 1;
      }
    }

    if (isStartingDash) {
      const left = this.cursors.left.isDown || this.cursors.a.isDown;
      const right = this.cursors.right.isDown || this.cursors.d.isDown;
      const up = this.cursors.up.isDown || this.cursors.w.isDown;
      const down = this.cursors.down.isDown || this.cursors.s.isDown;
      let directionX = Number(right) - Number(left);
      const directionY = Number(down) - Number(up);

      if (directionX === 0 && directionY === 0) {
        directionX = this.flipX ? -1 : 1;
      }

      const magnitude = Math.hypot(directionX, directionY);
      this.dashDirection = {
        x: directionX / magnitude,
        y: directionY / magnitude,
      };
      if (directionX !== 0) {
        this.setFlipX(directionX < 0);
      }

      this.dashAvailable = false;
      this.dashEndTime = now + DASH_DURATION;
    }

    const isDashingNow = now < this.dashEndTime;
    this.body.setAllowGravity(!isDashingNow);
    if (isDashingNow) {
      this.setMaxVelocity(DASH_SPEED, DASH_SPEED);
      this.setAcceleration(0, 0);
      this.setVelocity(
        this.dashDirection.x * DASH_SPEED,
        this.dashDirection.y * DASH_SPEED,
      );
    } else {
      this.setMaxVelocity(DASH_SPEED, MAX_VERTICAL_SPEED);
    }

    if (
      Phaser.Input.Keyboard.JustDown(this.cursors.space) &&
      this.scene.time.now - this.lastPunchTime >= PUNCH_COOLDOWN
    ) {
      this.lastPunchTime = this.scene.time.now;
      this.punchHitConsumed = false;
    }

    // Update the animation/texture based on the state of the player
    if (isDashingNow) {
      this.anims.play(`${this.textureKey}_${ANIMATION.DASH}`, true);
    } else if (now - this.lastPunchTime < PUNCH_DURATION) {
      this.anims.play(`${this.textureKey}_${ANIMATION.PUNCH}`, true);
    } else if (this.body.blocked.down) {
      this.anims.play(
        this.body.velocity.x
          ? `${this.textureKey}_${ANIMATION.RUN}`
          : `${this.textureKey}_${ANIMATION.IDLE}`,
        true,
      );
    } else {
      this.anims.stop();
      this.setTexture(this.textureKey, 10);
    }
  }

  getAttackHitbox() {
    if (
      this.punchHitConsumed ||
      this.scene.time.now - this.lastPunchTime >= PUNCH_DURATION
    ) {
      return null;
    }

    const hitboxWidth = 30;
    const hitboxHeight = 24;
    const hitboxX = this.flipX ? this.x - hitboxWidth - 4 : this.x + 4;

    return new Phaser.Geom.Rectangle(
      hitboxX,
      this.y - hitboxHeight / 2,
      hitboxWidth,
      hitboxHeight,
    );
  }

  markAttackHit() {
    this.punchHitConsumed = true;
  }
}
