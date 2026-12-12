/**
 * Pre-rendered particle sprites.
 *
 * Every sprite is drawn once into a 64×64 offscreen canvas (2× the 32px
 * design grid used by the reference gallery) and then blitted with
 * `drawImage`. No per-frame gradients, no per-particle DOM.
 *
 * Client-only: call these factories after mount.
 */

export type SpriteKind =
  | 'flake'
  | 'rain'
  | 'leaf'
  | 'petal'
  | 'bubble'
  | 'sun'
  | 'star'
  | 'confetti'
  | 'balloon'
  | 'lantern'
  | 'crescent'
  | 'flagPk'
  | 'tree'
  | 'gift'
  | 'bauble'
  | 'cane'
  | 'pumpkin'
  | 'bat'
  | 'ghost'
  | 'pencil'
  | 'book'
  | 'apple'
  | 'flower'
  | 'tag'
  | 'heart';

export interface SpriteSpec {
  kind: SpriteKind;
  color?: string;
}

type Draw = (g: CanvasRenderingContext2D) => void;

/** Create a 64×64 canvas with the 2× design scale already applied. */
function sprite(draw: Draw): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.scale(2, 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g);
  return canvas;
}

function starPath(g: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 ? inner : outer;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

const flake: Draw = (g) => {
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.translate(16, 16);
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -14);
    g.moveTo(0, -8);
    g.lineTo(-4, -12);
    g.moveTo(0, -8);
    g.lineTo(4, -12);
    g.stroke();
    g.rotate(Math.PI / 3);
  }
};

const rain = (color: string): Draw => (g) => {
  g.strokeStyle = color;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(22, 2);
  g.lineTo(10, 30);
  g.stroke();
};

const leaf = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(3, 29);
  g.quadraticCurveTo(2, 6, 27, 4);
  g.quadraticCurveTo(30, 26, 3, 29);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,.3)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(3, 29);
  g.lineTo(22, 10);
  g.stroke();
};

const petal = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(16, 29);
  g.bezierCurveTo(2, 20, 4, 6, 13, 3);
  g.lineTo(16, 7);
  g.lineTo(19, 3);
  g.bezierCurveTo(28, 6, 30, 20, 16, 29);
  g.fill();
};

const bubble: Draw = (g) => {
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(16, 16, 12, 0, 6.283);
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(16, 16, 7.5, 3.5, 4.6);
  g.stroke();
};

const sun: Draw = (g) => {
  g.fillStyle = '#fff6c2';
  g.strokeStyle = '#fff6c2';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(16, 16, 6, 0, 6.283);
  g.fill();
  g.translate(16, 16);
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.moveTo(0, -10);
    g.lineTo(0, -14);
    g.stroke();
    g.rotate(Math.PI / 4);
  }
};

const heart = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(16, 28);
  g.bezierCurveTo(2, 18, 4, 5, 16, 11);
  g.bezierCurveTo(28, 5, 30, 18, 16, 28);
  g.fill();
};

const star = (color: string): Draw => (g) => {
  g.fillStyle = color;
  starPath(g, 16, 16, 14, 6);
  g.fill();
};

const confetti = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.fillRect(6, 11, 20, 10);
};

const balloon = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(16, 12, 9, 11, 0, 0, 6.283);
  g.fill();
  g.beginPath();
  g.moveTo(16, 22);
  g.lineTo(13, 26);
  g.lineTo(19, 26);
  g.closePath();
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(16, 26);
  g.lineTo(16, 31);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.beginPath();
  g.ellipse(12.5, 8, 2, 3.5, 0, 0, 6.283);
  g.fill();
};

const lantern: Draw = (g) => {
  g.fillStyle = '#c4812a';
  g.fillRect(10, 4, 12, 3);
  g.fillRect(10, 25, 12, 3);
  g.fillStyle = '#f4b942';
  g.beginPath();
  g.moveTo(11, 7);
  g.lineTo(21, 7);
  g.lineTo(23, 25);
  g.lineTo(9, 25);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff1b8';
  g.fillRect(14, 10, 4, 12);
  g.strokeStyle = '#c4812a';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(16, 4);
  g.lineTo(16, 1);
  g.stroke();
};

const crescent = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(13, 17, 11, 0, 6.283);
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(18.5, 13.5, 9, 0, 6.283);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = color;
  starPath(g, 24, 8, 4.6, 1.9);
  g.fill();
};

const flagPk: Draw = (g) => {
  g.fillStyle = '#01411c';
  g.fillRect(2, 6, 28, 19);
  g.fillStyle = '#ffffff';
  g.fillRect(2, 6, 7, 19);
  g.beginPath();
  g.arc(19.5, 15.5, 5.6, 0, 6.283);
  g.fill();
  g.fillStyle = '#01411c';
  g.beginPath();
  g.arc(21.3, 14.4, 4.6, 0, 6.283);
  g.fill();
  g.fillStyle = '#ffffff';
  starPath(g, 23.4, 11.4, 2.8, 1.15);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 0.9;
  g.lineJoin = 'miter';
  g.strokeRect(2, 6, 28, 19);
};

const tree: Draw = (g) => {
  g.fillStyle = '#7a4a21';
  g.fillRect(14, 26, 4, 5);
  g.fillStyle = '#2e9b4f';
  g.beginPath();
  g.moveTo(16, 6);
  g.lineTo(24, 15);
  g.lineTo(8, 15);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(16, 11);
  g.lineTo(26, 22);
  g.lineTo(6, 22);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(16, 17);
  g.lineTo(28, 28);
  g.lineTo(4, 28);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffd86b';
  starPath(g, 16, 4, 3.6, 1.5);
  g.fill();
  g.fillStyle = '#ff5252';
  g.beginPath();
  g.arc(13, 20, 1.7, 0, 6.283);
  g.fill();
  g.beginPath();
  g.arc(19, 25, 1.7, 0, 6.283);
  g.fill();
  g.fillStyle = '#ffd86b';
  g.beginPath();
  g.arc(17, 14, 1.5, 0, 6.283);
  g.fill();
  g.beginPath();
  g.arc(10, 26, 1.5, 0, 6.283);
  g.fill();
};

const gift = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.fillRect(5, 13, 22, 15);
  g.fillStyle = 'rgba(0,0,0,.2)';
  g.fillRect(4, 10, 24, 5);
  g.fillStyle = color;
  g.fillRect(4, 10, 24, 4);
  g.fillStyle = '#ffffff';
  g.fillRect(14, 10, 4, 18);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(12.5, 7.5, 3, 0, 6.283);
  g.stroke();
  g.beginPath();
  g.arc(19.5, 7.5, 3, 0, 6.283);
  g.stroke();
};

const bauble = (color: string): Draw => (g) => {
  g.fillStyle = '#ffd86b';
  g.fillRect(13.5, 3, 5, 4);
  g.fillStyle = color;
  g.beginPath();
  g.arc(16, 19, 10, 0, 6.283);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath();
  g.ellipse(12, 14.5, 2.2, 3.6, 0.6, 0, 6.283);
  g.fill();
};

const cane: Draw = (g) => {
  g.lineCap = 'butt';
  g.lineWidth = 5;
  g.strokeStyle = '#ffffff';
  g.beginPath();
  g.moveTo(11, 29);
  g.lineTo(11, 12);
  g.quadraticCurveTo(11, 3, 19, 3);
  g.quadraticCurveTo(25, 3, 25, 10);
  g.stroke();
  g.strokeStyle = '#e03a3a';
  g.setLineDash([3.2, 3.2]);
  g.stroke();
  g.setLineDash([]);
};

const pumpkin: Draw = (g) => {
  g.fillStyle = '#f08a24';
  g.beginPath();
  g.ellipse(16, 19, 12, 10, 0, 0, 6.283);
  g.fill();
  g.strokeStyle = '#c76512';
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(16, 19, 6, 10, 0, 0, 6.283);
  g.stroke();
  g.fillStyle = '#4c8b2f';
  g.fillRect(14.5, 5, 3, 5);
  g.fillStyle = '#3a1d08';
  g.beginPath();
  g.moveTo(9, 18);
  g.lineTo(13, 18);
  g.lineTo(11, 14);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(19, 18);
  g.lineTo(23, 18);
  g.lineTo(21, 14);
  g.closePath();
  g.fill();
  g.strokeStyle = '#3a1d08';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(10, 23);
  g.lineTo(13, 25);
  g.lineTo(16, 23);
  g.lineTo(19, 25);
  g.lineTo(22, 23);
  g.stroke();
};

const bat: Draw = (g) => {
  g.fillStyle = '#120b1a';
  g.beginPath();
  g.ellipse(16, 17, 3, 5, 0, 0, 6.283);
  g.fill();
  g.beginPath();
  g.moveTo(14, 12);
  g.lineTo(15, 8.5);
  g.lineTo(16, 12);
  g.lineTo(17, 8.5);
  g.lineTo(18, 12);
  g.closePath();
  g.fill();
  const wing = () => {
    g.beginPath();
    g.moveTo(13, 15);
    g.quadraticCurveTo(8, 8, 1, 12);
    g.quadraticCurveTo(5, 14, 4, 19);
    g.quadraticCurveTo(8, 17, 10, 21);
    g.quadraticCurveTo(12, 19, 13, 21);
    g.closePath();
    g.fill();
  };
  wing();
  g.save();
  g.translate(32, 0);
  g.scale(-1, 1);
  wing();
  g.restore();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(14.8, 14.5, 0.9, 0, 6.283);
  g.fill();
  g.beginPath();
  g.arc(17.2, 14.5, 0.9, 0, 6.283);
  g.fill();
};

const ghost: Draw = (g) => {
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(6, 28);
  g.lineTo(6, 14);
  g.arc(16, 14, 10, Math.PI, 0);
  g.lineTo(26, 28);
  g.lineTo(22, 25);
  g.lineTo(19, 28);
  g.lineTo(16, 25);
  g.lineTo(13, 28);
  g.lineTo(10, 25);
  g.closePath();
  g.fill();
  g.fillStyle = '#2a1a3a';
  g.beginPath();
  g.arc(12, 15, 1.9, 0, 6.283);
  g.fill();
  g.beginPath();
  g.arc(20, 15, 1.9, 0, 6.283);
  g.fill();
  g.beginPath();
  g.ellipse(16, 20.5, 2, 2.6, 0, 0, 6.283);
  g.fill();
};

const pencil: Draw = (g) => {
  g.translate(16, 16);
  g.rotate(-Math.PI / 4);
  g.translate(-16, -16);
  g.fillStyle = '#f6c744';
  g.fillRect(5, 12, 17, 8);
  g.fillStyle = '#e0a826';
  g.fillRect(5, 15, 17, 2);
  g.fillStyle = '#c9c9c9';
  g.fillRect(4, 12, 2, 8);
  g.fillStyle = '#f08fa8';
  g.fillRect(1, 12, 3, 8);
  g.fillStyle = '#f0cfa0';
  g.beginPath();
  g.moveTo(22, 12);
  g.lineTo(22, 20);
  g.lineTo(29, 16);
  g.closePath();
  g.fill();
  g.fillStyle = '#333333';
  g.beginPath();
  g.moveTo(26.6, 14.7);
  g.lineTo(26.6, 17.3);
  g.lineTo(29, 16);
  g.closePath();
  g.fill();
};

const book = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.fillRect(5, 5, 22, 22);
  g.fillStyle = 'rgba(0,0,0,.22)';
  g.fillRect(5, 5, 3, 22);
  g.fillStyle = '#ffffff';
  g.fillRect(11, 9, 12, 7);
  g.fillStyle = color;
  g.fillRect(13, 11, 8, 1.5);
  g.fillRect(13, 13.5, 6, 1.5);
};

const apple: Draw = (g) => {
  g.fillStyle = '#e04646';
  g.beginPath();
  g.arc(12.5, 18, 8, 0, 6.283);
  g.arc(19.5, 18, 8, 0, 6.283);
  g.fill();
  g.strokeStyle = '#6b4423';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(16, 11);
  g.lineTo(17, 5);
  g.stroke();
  g.fillStyle = '#4caf50';
  g.beginPath();
  g.ellipse(21, 7, 4.2, 2, -0.5, 0, 6.283);
  g.fill();
};

const flower = (color: string): Draw => (g) => {
  g.translate(16, 16);
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.ellipse(0, -7, 4.5, 6.5, 0, 0, 6.283);
    g.fill();
    g.rotate((Math.PI * 2) / 5);
  }
  g.fillStyle = '#ffd166';
  g.beginPath();
  g.arc(0, 0, 4, 0, 6.283);
  g.fill();
};

const tag = (color: string): Draw => (g) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(4, 8);
  g.lineTo(21, 8);
  g.lineTo(29, 16);
  g.lineTo(21, 24);
  g.lineTo(4, 24);
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(23, 16, 2.2, 0, 6.283);
  g.fill();
  g.globalCompositeOperation = 'source-over';
};

const drawers: Record<SpriteKind, (color?: string) => Draw> = {
  flake: () => flake,
  rain: (color) => rain(color ?? '#bcd6ee'),
  leaf: (color) => leaf(color ?? '#e07b2e'),
  petal: (color) => petal(color ?? '#ffffff'),
  bubble: () => bubble,
  sun: () => sun,
  star: (color) => star(color ?? '#ffd86b'),
  confetti: (color) => confetti(color ?? '#ffffff'),
  balloon: (color) => balloon(color ?? '#ff6b6b'),
  lantern: () => lantern,
  crescent: (color) => crescent(color ?? '#ffd86b'),
  flagPk: () => flagPk,
  tree: () => tree,
  gift: (color) => gift(color ?? '#d63b3b'),
  bauble: (color) => bauble(color ?? '#e03a3a'),
  cane: () => cane,
  pumpkin: () => pumpkin,
  bat: () => bat,
  ghost: () => ghost,
  pencil: () => pencil,
  book: (color) => book(color ?? '#ef8a3a'),
  apple: () => apple,
  flower: (color) => flower(color ?? '#ffffff'),
  tag: (color) => tag(color ?? '#f4b942'),
  heart: (color) => heart(color ?? '#ff8fb1'),
};

/** Build one sprite from a spec. */
export function buildSprite(spec: SpriteSpec): HTMLCanvasElement {
  return sprite(drawers[spec.kind](spec.color));
}

/** Build every sprite for an effect (order matters: particle `k` indexes it). */
export function buildSprites(specs: readonly SpriteSpec[]): HTMLCanvasElement[] {
  return specs.map(buildSprite);
}

/** Crescent moon overlay used by the Ramadan effect. */
export function buildMoonSprite(): HTMLCanvasElement {
  return sprite((g) => {
    g.fillStyle = '#ffd86b';
    g.beginPath();
    g.arc(16, 16, 14, 0, 6.283);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(10, 16, 13, 0, 6.283);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  });
}
