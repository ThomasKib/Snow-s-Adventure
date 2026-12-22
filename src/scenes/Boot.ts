import { Scene } from 'phaser';

import { KEY } from '../constants';
import { Spider } from '../sprites';
import { initializeLevels } from '../utils/levels';

export class Boot extends Scene {
  constructor() {
    super(KEY.SCENE.BOOT);
  }

  preload() {
    this.load.image(KEY.IMAGE.ANTON, 'sprites/anton.png');
    this.load.image(KEY.IMAGE.MAMA, 'sprites/mam dialog.png');

    this.load.spritesheet(KEY.SPRITESHEET.PLAYER, 'sprites/cat.png', {
      frameWidth: 32,
      frameHeight: 32,
      margin: 1,
      spacing: 2,
    });

    this.load.spritesheet(
      KEY.SPRITESHEET.PLAYER_GRAY_CAT,
      'sprites/gray-cat-final-32px-extruded.png',
      {
        frameWidth: 32,
        frameHeight: 32,
        margin: 1,
        spacing: 2,
      },
    );

    this.load.spritesheet(
      KEY.SPRITESHEET.PLAYER_BLACK_CAT,
      'sprites/black-cat-final-32px-extruded.png',
      {
        frameWidth: 32,
        frameHeight: 32,
        margin: 1,
        spacing: 2,
      },
    );

    this.load.spritesheet(
      KEY.SPRITESHEET.PLAYER_MAMA,
      'sprites/mama-player-32px-extruded.png',
      {
        frameWidth: 32,
        frameHeight: 32,
        margin: 1,
        spacing: 2,
      },
    );

    this.load.spritesheet(
      KEY.SPRITESHEET.MOUSE_ENEMY,
      'sprites/mouse-enemy-32px-aligned.png',
      {
        frameWidth: 32,
        frameHeight: 32,
      },
    );

    this.load.spritesheet(
      KEY.SPRITESHEET.FLY_ENEMY,
      'sprites/fly-enemy-32px-outline.png',
      {
        frameWidth: 32,
        frameHeight: 32,
      },
    );

    this.load.spritesheet(
      KEY.SPRITESHEET.SPIDER_ENEMY,
      'sprites/spider-enemy-32px-outline.png',
      {
        frameWidth: 32,
        frameHeight: 32,
      },
    );

    this.load.image(KEY.IMAGE.SPIKE, 'sprites/0x72-industrial-spike.png');
    this.load.image(KEY.IMAGE.CAGE, 'tilemaps/cage-tile-64px-plain.png');
    this.load.spritesheet(
      KEY.SPRITESHEET.CAGE_RESCUE,
      'rescue-cage-64px-sheet.png',
      {
        frameWidth: 64,
        frameHeight: 64,
      },
    );
    this.load.image(
      KEY.IMAGE.TILES,
      'tilemaps/0x72-industrial-tileset-32px-extruded.png',
    );

    this.load.tilemapTiledJSON(
      KEY.TILEMAP.PLATFORMER,
      'tilemaps/platformer.json',
    );
  }

  create() {
    Spider.createAnimations(this);
    void initializeLevels().finally(() => {
      this.scene.start(KEY.SCENE.START_SCREEN);
    });
  }
}
