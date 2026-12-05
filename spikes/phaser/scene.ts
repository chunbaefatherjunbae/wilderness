// Same scene for Phaser 3 and 4 (identical API surface used): tilemap + depth-sorted entity images + follow camera.
import { TILE, SIZE, WORLD, CHUNK } from '../../src/world/world.ts';
import { makeSim, advance, beginWork, endWork, tileset, blob, TERRAINS } from './harness.ts';

export function start(Phaser: any, label: string) {
  const sim = makeSim(), { world, state } = sim;
  class Bench extends Phaser.Scene {
    player: any;
    create() {
      this.textures.addCanvas('tiles', tileset());
      this.textures.addCanvas('tree', blob(72, 72, ['#203a28', '#2a4830', '#355735', '#46663d']));
      this.textures.addCanvas('small', blob(48, 40, ['#687367', '#ab8a57', '#bb7756']));
      this.textures.addCanvas('person', blob(24, 36, ['#3b4f3b', '#b7a184', '#4b5040']));
      const data: number[][] = [];
      for (let y = 0; y < SIZE; y++) { const row: number[] = []; for (let x = 0; x < SIZE; x++) row.push(TERRAINS.indexOf(world.terrain(x, y)) * 6 + ((x * 7 + y * 13) % 6)); data.push(row); }
      const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
      map.createLayer(0, map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0), 0, 0);
      for (let cy = 0; cy < SIZE / CHUNK; cy++) for (let cx = 0; cx < SIZE / CHUNK; cx++) for (const e of world.chunk(cx, cy)) {
        const tree = e.kind === 'tree';
        this.add.image(e.x, e.y + (tree ? -21 : -10), tree ? 'tree' : 'small').setDepth(e.y);
      }
      this.player = this.add.image(state.x, state.y - 13, 'person').setDepth(state.y);
      const cam = this.cameras.main;
      cam.setBounds(0, 0, WORLD, WORLD);
      cam.setZoom(this.scale.height < 400 ? 1 : 1.2);
      cam.startFollow(this.player, true);
      this.game.events.on(Phaser.Core.Events.PRE_STEP, beginWork);
      this.game.events.on(Phaser.Core.Events.POST_RENDER, endWork);
    }
    update(_t: number, delta: number) {
      advance(sim, delta);
      this.player.setPosition(state.x, state.y - 13).setDepth(state.y);
    }
  }
  (window as any).benchLabel = label;
  return new Phaser.Game({ type: Phaser.AUTO, parent: 'app', backgroundColor: '#263a29', pixelArt: true, roundPixels: true, scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight }, scene: Bench, banner: false });
}
