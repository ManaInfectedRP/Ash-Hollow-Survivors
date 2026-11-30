import Phaser from 'phaser';

/**
 * React → Phaser commands:
 *  'start'  (charId: string, mode: 'normal' | 'bloodbath')
 *  'pick'   (index: number)        choose a level-up / chest offer
 *  'pause' / 'resume' / 'quit' / 'retry'
 *  'flow'   ()                     toggle the flow-field overlay
 */
export const bus = new Phaser.Events.EventEmitter();

/** Virtual joystick written by the touch layer, read by the player. */
export const stick = { x: 0, y: 0, active: false };
