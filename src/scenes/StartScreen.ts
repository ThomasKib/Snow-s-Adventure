import Phaser from 'phaser';

import { KEY } from '../constants';
import {
  getCompletedLevelNames,
  getSavedLevels,
  hasCollectedAllSecrets,
  selectLevel,
} from '../utils/levels';
import {
  formatSpeedrunTime,
  getFinishedSpeedrunTime,
  getSpeedrunSplits,
  isSpeedrunModeUnlocked,
  resumeSpeedrunTimer,
  startSpeedrunMode,
  startSpeedrunTimer,
} from '../utils/speedrunTimer';

const SELECTED_CHARACTER_KEY = 'selectedCharacter';
const MORTY_UNLOCKED_KEY = 'anton-adventure-morty-unlocked';
const LUCY_UNLOCKED_KEY = 'anton-adventure-lucy-unlocked';
const MAMA_UNLOCKED_KEY = 'anton-adventure-mama-unlocked';

export class StartScreen extends Phaser.Scene {
  private selectedTexture: string = KEY.SPRITESHEET.PLAYER;
  private characterHighlights = new Map<string, Phaser.GameObjects.Rectangle>();

  constructor() {
    super(KEY.SCENE.START_SCREEN);
  }

  create() {
    this.cameras.main.setBackgroundColor('#1d212d');

    const finishedSpeedrunTime = getFinishedSpeedrunTime();
    if (finishedSpeedrunTime !== null) {
      this.add
        .text(1168, 30, `Time: ${formatSpeedrunTime(finishedSpeedrunTime)}`, {
          fontFamily: 'monospace',
          fontSize: '22px',
          color: '#ebcb8b',
          fontStyle: 'bold',
          backgroundColor: '#1d212d',
          padding: { x: 10, y: 6 },
        })
        .setOrigin(1, 0);
    }

    const savedTexture = localStorage.getItem(SELECTED_CHARACTER_KEY);
    const mortyUnlocked = localStorage.getItem(MORTY_UNLOCKED_KEY) === 'true';
    const lucyUnlocked = localStorage.getItem(LUCY_UNLOCKED_KEY) === 'true';
    const mamaUnlocked = localStorage.getItem(MAMA_UNLOCKED_KEY) === 'true';
    this.selectedTexture =
      savedTexture === KEY.SPRITESHEET.PLAYER_GRAY_CAT && mortyUnlocked
        ? KEY.SPRITESHEET.PLAYER_GRAY_CAT
        : savedTexture === KEY.SPRITESHEET.PLAYER_BLACK_CAT && lucyUnlocked
          ? KEY.SPRITESHEET.PLAYER_BLACK_CAT
          : savedTexture === KEY.SPRITESHEET.PLAYER_MAMA && mamaUnlocked
            ? KEY.SPRITESHEET.PLAYER_MAMA
            : KEY.SPRITESHEET.PLAYER;
    this.registry.set('selectedPlayerTexture', this.selectedTexture);

    this.add
      .text(600, 90, "SNOW'S MISSION", {
        fontFamily: 'monospace',
        fontSize: '54px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.add
      .text(600, 145, 'Waehle deinen Charakter', {
        fontFamily: 'monospace',
        fontSize: '24px',
        color: '#d8dee9',
      })
      .setOrigin(0.5);

    const characters = [
      { texture: KEY.SPRITESHEET.PLAYER, label: 'Snow', unlocked: true },
      {
        texture: KEY.SPRITESHEET.PLAYER_GRAY_CAT,
        label: 'Morty',
        unlocked: mortyUnlocked,
      },
      {
        texture: KEY.SPRITESHEET.PLAYER_BLACK_CAT,
        label: 'Lucy',
        unlocked: lucyUnlocked,
      },
      ...(mamaUnlocked
        ? [
            {
              texture: KEY.SPRITESHEET.PLAYER_MAMA,
              label: 'Mama',
              unlocked: true,
            },
          ]
        : []),
    ];
    const cardSpacing = 300;
    const startX = 600 - ((characters.length - 1) * cardSpacing) / 2;
    characters.forEach((character, index) => {
      this.createCharacterCard(
        startX + index * cardSpacing,
        character.texture,
        character.label,
        character.unlocked,
      );
    });

    const startButton = this.add
      .rectangle(600, 500, 320, 70, 0x5e81ac)
      .setStrokeStyle(4, 0xeceff4)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(600, 500, 'SPIEL STARTEN', {
        fontFamily: 'monospace',
        fontSize: '28px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    startButton.on('pointerover', () => startButton.setFillStyle(0x81a1c1));
    startButton.on('pointerout', () => startButton.setFillStyle(0x5e81ac));
    startButton.on('pointerup', () => {
      this.showLevelOverview();
    });

    this.input.keyboard?.on('keydown-ENTER', () => {
      this.showLevelOverview();
    });
  }

  private createCharacterCard(
    x: number,
    texture: string,
    label: string,
    unlocked = true,
  ) {
    const card = this.add
      .rectangle(x, 305, 260, 210, 0x2e3440)
      .setStrokeStyle(4, texture === this.selectedTexture ? 0xebcb8b : 0x4c566a)
      .setInteractive({ useHandCursor: unlocked });
    this.characterHighlights.set(texture, card);

    if (unlocked) {
      this.add.sprite(x, 275, texture, 0).setScale(3);
    } else {
      this.add
        .sprite(x, 275, texture, 0)
        .setScale(3)
        .setTint(0x050505)
        .setAlpha(0.9);
    }
    this.add
      .text(x, 365, unlocked ? label : '', {
        fontFamily: 'monospace',
        fontSize: '26px',
        color: unlocked ? '#eceff4' : '#7b8291',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    card.on('pointerup', () => {
      if (unlocked) {
        this.selectCharacter(texture);
      }
    });
  }

  private selectCharacter(texture: string) {
    this.selectedTexture = texture;
    this.registry.set('selectedPlayerTexture', texture);
    localStorage.setItem(SELECTED_CHARACTER_KEY, texture);

    this.characterHighlights.forEach((card, cardTexture) => {
      card.setStrokeStyle(4, cardTexture === texture ? 0xebcb8b : 0x4c566a);
    });
  }

  private showLevelOverview() {
    this.registry.set('selectedPlayerTexture', this.selectedTexture);
    this.children.removeAll(true);
    this.cameras.main.setBackgroundColor('#1d212d');

    this.add
      .text(600, 70, 'LEVEL AUSWAHLEN', {
        fontFamily: 'monospace',
        fontSize: '42px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const normalizeLevelNumber = (name: string): number => {
      if (name.trim().toLowerCase() === 'tutorial') {
        return 0;
      }
      const match = /^level\s*-?[_ ]?(\d+)$/i.exec(name.trim());
      return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
    };

    const levels = getSavedLevels()
      .filter((level) => Number.isFinite(normalizeLevelNumber(level.name)))
      .sort(
        (first, second) =>
          normalizeLevelNumber(first.name) - normalizeLevelNumber(second.name),
      );
    const completedNames = getCompletedLevelNames();
    const currentLevel = levels.find(
      (level) => !completedNames.has(level.name),
    );
    const speedrunSplits = getSpeedrunSplits();

    levels.forEach((level, index) => {
      const completed = completedNames.has(level.name);
      const isCurrent = level === currentLevel;
      const available = completed || isCurrent;
      const levelNumber = normalizeLevelNumber(level.name);
      const hasAllSecrets = hasCollectedAllSecrets(level);
      const column = index % 4;
      const row = Math.floor(index / 4);
      const x = 210 + column * 260;
      const y = 210 + row * 170;
      const card = this.add
        .rectangle(x, y, 220, 130, available ? 0x2e3440 : 0x20242e)
        .setStrokeStyle(
          4,
          hasAllSecrets
            ? 0xff4f78
            : isCurrent
              ? 0xebcb8b
              : available
                ? 0x81a1c1
                : 0x3b404c,
        )
        .setInteractive({ useHandCursor: available });

      this.add
        .text(
          x,
          y - 12,
          levelNumber === 0 ? 'Tutorial' : `Level ${String(levelNumber)}`,
          {
            fontFamily: 'monospace',
            fontSize: '24px',
            color: available ? '#eceff4' : '#666b78',
            fontStyle: 'bold',
          },
        )
        .setOrigin(0.5);

      if (completed) {
        this.add
          .text(x, y + 35, 'Geschafft', {
            fontFamily: 'monospace',
            fontSize: '16px',
            color: '#a3be8c',
          })
          .setOrigin(0.5);
        const split = speedrunSplits[level.name];
        if (split !== undefined) {
          this.add
            .text(x, y + 58, formatSpeedrunTime(split), {
              fontFamily: 'monospace',
              fontSize: '14px',
              color: '#ebcb8b',
            })
            .setOrigin(0.5);
        }
      } else if (isCurrent) {
        this.add
          .text(x, y + 35, 'Aktuelles Level', {
            fontFamily: 'monospace',
            fontSize: '16px',
            color: '#ebcb8b',
          })
          .setOrigin(0.5);
      }
      if (available) {
        card.on('pointerup', () => {
          if (level.name.trim().toLowerCase() === 'tutorial') {
            startSpeedrunTimer();
          } else {
            resumeSpeedrunTimer();
          }
          selectLevel(level.name);
          this.scene.start(KEY.SCENE.GAME);
        });
      }
    });

    if (isSpeedrunModeUnlocked()) {
      const speedrunButton = this.add
        .rectangle(600, 520, 260, 60, 0xb48ead)
        .setStrokeStyle(3, 0xebcb8b)
        .setInteractive({ useHandCursor: true });
      this.add
        .text(600, 520, 'SPEEDRUN STARTEN', {
          fontFamily: 'monospace',
          fontSize: '20px',
          color: '#1d212d',
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      speedrunButton.on('pointerover', () =>
        speedrunButton.setFillStyle(0xd8a7d5),
      );
      speedrunButton.on('pointerout', () =>
        speedrunButton.setFillStyle(0xb48ead),
      );
      speedrunButton.on('pointerup', () => {
        startSpeedrunMode();
        const tutorial =
          levels.find(
            (level) => level.name.trim().toLowerCase() === 'tutorial',
          ) ?? levels[0];
        if (tutorial) {
          selectLevel(tutorial.name);
          this.scene.start(KEY.SCENE.GAME);
        }
      });
    }

    const backButton = this.add
      .rectangle(980, 520, 260, 60, 0x5e81ac)
      .setStrokeStyle(3, 0xeceff4)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(980, 520, 'ZURUECK', {
        fontFamily: 'monospace',
        fontSize: '22px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    backButton.on('pointerup', () => this.scene.restart());
  }
}
