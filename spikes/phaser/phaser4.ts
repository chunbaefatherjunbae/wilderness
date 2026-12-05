import * as Phaser from 'phaser4';
import { start } from './scene.ts';
const game = start(Phaser, 'phaser ' + Phaser.VERSION);
(window as any).benchRenderer = () => (game.renderer.type === Phaser.WEBGL ? 'WebGL' : 'Canvas');
