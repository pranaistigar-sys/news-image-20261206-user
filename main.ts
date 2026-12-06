// THE WORLD TODAY — one-page newspaper front page for Sunday 6 December 2026.
// Renders a 1024x1024 indexed-colour PNG to /output/entry.png.
// Node standard library only. No network, no clock, no randomness: fully deterministic.

import * as fs from "node:fs";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette ---
// Warm newsprint palette. Index 0 is the paper colour.
const PAL: Array<[number, number, number]> = [
  [247, 243, 232], // 0 paper
  [26, 26, 26],    // 1 ink
  [179, 38, 30],   // 2 red
  [31, 58, 95],    // 3 navy
  [107, 107, 102], // 4 grey
  [216, 210, 192], // 5 rule
  [191, 217, 232], // 6 sky
  [217, 179, 128], // 7 sand
  [138, 107, 74],  // 8 mountain brown
  [46, 93, 67],    // 9 green
  [201, 162, 39],  // 10 gold
  [46, 110, 106],  // 11 teal
  [127, 168, 201], // 12 light blue
  [122, 31, 26],   // 13 dark red
  [255, 253, 245], // 14 cream
  [0, 0, 0],       // 15 black
  [217, 123, 41],  // 16 orange
  [242, 217, 140], // 17 pale yellow
  [74, 85, 104],   // 18 slate
  [168, 198, 134], // 19 light green
  [176, 141, 87],  // 20 dark sand
  [94, 66, 43],    // 21 dark brown
  [255, 255, 255], // 22 white
  [232, 196, 196], // 23 pale rose
];
const PAPER = 0, INK = 1, RED = 2, NAVY = 3, GREY = 4, RULE = 5, SKY = 6;
const SAND = 7, MOUNT = 8, GREEN = 9, GOLD = 10, TEAL = 11, LBLUE = 12;
const DRED = 13, CREAM = 14, BLACK = 15, ORANGE = 16, PALE = 17, SLATE = 18;
const LGREEN = 19, DSAND = 20, BROWN = 21, WHITE = 22, PROSE = 23;

// ------------------------------------------------------------- framebuffer ---
const fb = new Uint8Array(W * H).fill(PAPER);

function px(x: number, y: number, c: number): void {
  if (x >= 0 && x < W && y >= 0 && y < H) fb[y * W + x] = c;
}
function rect(x: number, y: number, w: number, h: number, c: number): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(i, j, c);
}
function hline(x: number, y: number, w: number, c: number): void { rect(x, y, w, 1, c); }
function vline(x: number, y: number, h: number, c: number): void { rect(x, y, 1, h, c); }
function circle(cx: number, cy: number, r: number, c: number): void {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (x * x + y * y <= r * r) px(cx + x, cy + y, c);
  }
}
function ring(cx: number, cy: number, r: number, c: number): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}
function line(x0: number, y0: number, x1: number, y1: number, c: number): void {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    px(x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function poly(pts: Array<[number, number]>, c: number): void {
  let minY = 1e9, maxY = -1e9;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) px(x, y, c);
    }
  }
}

// ------------------------------------------------------------------- font ---
// 5x7 bitmap font. Each glyph is 7 rows; bit 4 is the leftmost pixel.
const FONT: Record<string, number[]> = {
  "A": [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  "B": [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  "C": [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  "D": [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  "E": [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  "F": [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  "G": [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  "H": [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  "I": [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "J": [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  "K": [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  "L": [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  "M": [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  "N": [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  "O": [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  "P": [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  "Q": [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  "R": [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  "S": [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  "T": [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  "U": [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  "V": [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  "W": [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  "X": [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  "Y": [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  "Z": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "a": [0, 0x0e, 0x01, 0x0f, 0x11, 0x0f, 0],
  "b": [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e],
  "c": [0, 0x0e, 0x11, 0x10, 0x11, 0x0e, 0],
  "d": [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f],
  "e": [0, 0x0e, 0x11, 0x1f, 0x10, 0x0e, 0],
  "f": [0x06, 0x08, 0x08, 0x1e, 0x08, 0x08, 0x08],
  "g": [0, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  "h": [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11],
  "i": [0x04, 0, 0x0c, 0x04, 0x04, 0x04, 0x0e],
  "j": [0x02, 0, 0x06, 0x02, 0x02, 0x12, 0x0c],
  "k": [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  "l": [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "m": [0, 0x1a, 0x15, 0x15, 0x15, 0x15, 0],
  "n": [0, 0x16, 0x19, 0x11, 0x11, 0x11, 0],
  "o": [0, 0x0e, 0x11, 0x11, 0x11, 0x0e, 0],
  "p": [0, 0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10],
  "q": [0, 0x0d, 0x13, 0x11, 0x0f, 0x01, 0x01],
  "r": [0, 0x16, 0x19, 0x10, 0x10, 0x10, 0],
  "s": [0, 0x0f, 0x10, 0x0e, 0x01, 0x1e, 0],
  "t": [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06],
  "u": [0, 0x11, 0x11, 0x11, 0x13, 0x0d, 0],
  "v": [0, 0x11, 0x11, 0x11, 0x0a, 0x0a, 0x04],
  "w": [0, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  "x": [0, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0],
  "y": [0, 0x11, 0x11, 0x0f, 0x01, 0x11, 0x0e],
  "z": [0, 0x1f, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  "-": [0, 0, 0, 0x1f, 0, 0, 0],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  '"': [0x0a, 0x0a, 0x0a, 0, 0, 0, 0],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  "$": [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "+": [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0],
  "=": [0, 0, 0x1f, 0, 0x1f, 0, 0],
  "*": [0, 0x04, 0x15, 0x0e, 0x15, 0x04, 0],
  "·": [0, 0, 0, 0x0c, 0x0c, 0, 0],
};

function drawChar(ch: string, x: number, y: number, s: number, c: number): void {
  const g = FONT[ch];
  if (!g) return;
  for (let r = 0; r < 7; r++) {
    const row = g[r];
    for (let col = 0; col < 5; col++) {
      if (row & (1 << (4 - col))) rect(x + col * s, y + r * s, s, s, c);
    }
  }
}
// Returns the x position after the last character.
function drawText(t: string, x: number, y: number, s: number, c: number, bold = false): number {
  let cx = x;
  for (const ch of t) {
    drawChar(ch, cx, y, s, c);
    if (bold) drawChar(ch, cx + 1, y, s, c);
    cx += 6 * s;
  }
  return cx;
}
function textW(t: string, s: number): number { return t.length * 6 * s; }
function centerText(t: string, y: number, s: number, c: number, bold = false, x0 = 0, x1 = W): void {
  const w = textW(t, s);
  drawText(t, x0 + Math.floor((x1 - x0 - w) / 2), y, s, c, bold);
}
function wrapText(t: string, maxChars: number): string[] {
  const words = t.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (next.length > maxChars && cur) { lines.push(cur); cur = w; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- PNG out ---
const CRC_TABLE: Uint32Array = (() => {
  const tab = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tab[n] = c >>> 0;
  }
  return tab;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // colour type 3 = palette
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = Buffer.alloc(PAL.length * 3);
  PAL.forEach((rgb, i) => { plte[i * 3] = rgb[0]; plte[i * 3 + 1] = rgb[1]; plte[i * 3 + 2] = rgb[2]; });
  const raw = Buffer.alloc(H * (1 + W));
  for (let y = 0; y < H; y++) {
    raw[y * (W + 1)] = 0; // filter: none
    for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = fb[y * W + x];
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("PLTE", plte),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ scenes ---
// Hero scene: the Reko Diq copper and gold mine in the Balochistan desert.
function heroScene(x: number, y: number, w: number, h: number): void {
  // sky bands, dusk gold to pale blue
  rect(x, y, w, 52, PALE);
  rect(x, y + 52, w, 48, SKY);
  rect(x, y + 100, w, h - 100, SAND);
  // sun
  circle(x + w - 66, y + 42, 24, GOLD);
  circle(x + w - 66, y + 42, 18, ORANGE);
  // distant mountains
  poly([[x, y + 118], [x + 70, y + 62], [x + 130, y + 118]], MOUNT);
  poly([[x + 110, y + 118], [x + 210, y + 58], [x + 300, y + 118]], DSAND);
  poly([[x + 260, y + 118], [x + 340, y + 74], [x + w, y + 118]], MOUNT);
  // mine headframe silhouette
  const hx = x + 96, hy = y + 118;
  line(hx - 26, hy, hx - 8, hy - 66, BROWN);
  line(hx + 26, hy, hx + 8, hy - 66, BROWN);
  line(hx - 14, hy - 40, hx + 14, hy - 40, BROWN);
  line(hx - 20, hy - 18, hx + 20, hy - 18, BROWN);
  rect(hx - 12, hy - 78, 24, 12, BROWN);
  ring(hx, hy - 72, 9, BROWN);
  line(hx, hy - 72, hx + 34, hy - 30, BROWN);
  // low mine buildings
  rect(x + 190, hy - 26, 62, 26, SLATE);
  rect(x + 258, hy - 18, 44, 18, BROWN);
  rect(x + 196, hy - 20, 10, 8, GOLD);
  rect(x + 214, hy - 20, 10, 8, GOLD);
  rect(x + 232, hy - 20, 10, 8, GOLD);
  // conveyor to the pit
  line(x + 150, hy - 6, x + 330, hy + 26, BROWN);
  line(x + 150, hy + 2, x + 330, hy + 34, BROWN);
  // haul truck on the road
  rect(x + 250, hy + 34, 74, 20, ORANGE);
  rect(x + 250, hy + 22, 30, 12, ORANGE);
  rect(x + 256, hy + 25, 18, 8, LBLUE);
  circle(x + 266, hy + 56, 7, BLACK);
  circle(x + 306, hy + 56, 7, BLACK);
  // road band
  rect(x, hy + 58, w, 10, DSAND);
  hline(x, hy + 58, w, BROWN);
  // scrub tufts
  for (const sx of [18, 52, 350, 372]) {
    line(x + sx, hy + 52, x + sx - 4, hy + 42, GREEN);
    line(x + sx, hy + 52, x + sx + 4, hy + 42, GREEN);
    line(x + sx, hy + 52, x + sx, hy + 40, GREEN);
  }
  // frame
  rect(x, y, w, 2, INK);
  rect(x, y + h - 2, w, 2, INK);
  rect(x, y, 2, h, INK);
  rect(x + w - 2, y, 2, h, INK);
}

// Small scene band for a medium card. variant: 0 skyline, 1 columns, 2 dam, 3 dome.
function miniScene(variant: number, x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  if (variant === 0) {
    // city skyline at dusk
    rect(x, y, w, h, NAVY);
    const tops = [14, 6, 20, 10, 4, 16, 8];
    for (let i = 0; i < 7; i++) {
      const bx = x + 6 + i * 32, bh = h - tops[i] - 4;
      rect(bx, y + h - bh, 24, bh, SLATE);
      for (let wy = y + h - bh + 4; wy < y + h - 4; wy += 7) {
        for (let wx = bx + 4; wx < bx + 20; wx += 8) px(wx, wy, GOLD);
      }
    }
    circle(x + w - 26, y + 10, 6, PALE);
  } else if (variant === 1) {
    // courthouse columns
    rect(x, y, w, h, CREAM);
    poly([[x + 8, y + 12], [x + w / 2, y + 2], [x + w - 8, y + 12]], DRED);
    for (let i = 0; i < 4; i++) {
      const cx = x + 22 + i * 52;
      rect(cx, y + 14, 10, h - 18, SLATE);
    }
    rect(x + 8, y + h - 6, w - 16, 4, SLATE);
  } else if (variant === 2) {
    // dam and river
    rect(x, y, w, h, LBLUE);
    poly([[x, y + 8], [x + w, y + 14], [x + w, y + 22], [x, y + 16]], WHITE);
    rect(x + 20, y + 16, w - 40, h - 16, GREY);
    for (let i = 0; i < 5; i++) {
      const wx = x + 34 + i * 40;
      hline(wx, y + 24 + (i % 2) * 4, 22, WHITE);
    }
    rect(x, y + h - 8, w, 8, TEAL);
  } else {
    // capitol dome
    rect(x, y, w, h, PALE);
    rect(x + 14, y + h - 12, w - 28, 12, SLATE);
    circle(x + w / 2, y + 16, 12, SLATE);
    rect(x + w / 2 - 14, y + 16, 28, h - 28, SLATE);
    rect(x + w / 2 - 2, y + 2, 4, 6, GOLD);
    for (let i = 0; i < 3; i++) {
      rect(x + 30 + i * 14, y + h - 22, 8, 10, NAVY);
    }
  }
}

// ------------------------------------------------------------------ stories ---
// Every story below was reported on Sunday 6 December 2026 and names its source.
// Lead story: the Reko Diq mine attack in Pakistan.
const LEAD_KICKER = "PAKISTAN - LEAD STORY";
const LEAD_HEAD = ["EIGHT HOSTAGES KILLED IN", "ATTACK ON PAKISTAN MINE"];
const LEAD_DECK =
  "Militants stormed the Reko Diq copper and gold mine in Balochistan on Sunday, " +
  "killing eight people, including three foreigners. Operator Barrick suspended " +
  "work at the site as Pakistani forces said all the attackers were dead.";
const LEAD_SOURCE = "Sources: AP - AFP - NPR - 6 December 2026";
const LEAD_CAPTION = "Reko Diq mine, Balochistan - illustration";

type Medium = { kicker: string; head: string[]; source: string; scene: number };
const MEDIUM: Medium[] = [
  {
    kicker: "MIDDLE EAST",
    head: ["ISRAEL SAYS IT", "KILLED HAMAS", "MILITARY CHIEF"],
    source: "BBC - 6 Dec 2026",
    scene: 0,
  },
  {
    kicker: "UNITED STATES",
    head: ["US ARMY EXECUTES", "FORT HOOD GUNMAN", "BY FIRING SQUAD"],
    source: "AP - 6 Dec 2026",
    scene: 1,
  },
  {
    kicker: "UKRAINE",
    head: ["TWELVE DEAD AS", "RUSSIAN STRIKES", "HIT UKRAINE"],
    source: "Reuters - 6 Dec 2026",
    scene: 2,
  },
  {
    kicker: "WASHINGTON",
    head: ["CIA: PUTIN", "UNLIKELY TO SEEK", "PEACE BEFORE SPRING"],
    source: "Reuters - 6 Dec 2026",
    scene: 3,
  },
];

type Brief = { head: string; source: string };
const BRIEFS: Brief[] = [
  { head: "Eisenkot races to form new government", source: "AP" },
  { head: "Five tankers on fire in Strait of Hormuz", source: "Reuters" },
  { head: "Lebanon's Aoun urges calm after protests", source: "Reuters" },
  { head: "Hezbollah vows to keep protesting", source: "Euronews" },
  { head: "Rain floods Gaza camps, 4,000 displaced", source: "Anadolu" },
  { head: "Iran opens dialogue with Gulf states", source: "Anadolu" },
  { head: "Tunnel fire in China kills 26 people", source: "Euronews" },
  { head: "China expels Japanese fishing boat", source: "Xinhua" },
  { head: "Bank of Japan may raise rate to 1.5%", source: "Reuters" },
  { head: "Market collapse in East Java kills three", source: "The Hindu" },
  { head: "Shark kills surfer off Australian coast", source: "BBC" },
  { head: "Crowds mark Bondi shooting anniversary", source: "BBC" },
  { head: "Senegal leader visits Bargny families", source: "AFP" },
  { head: "Floods and landslides hit Ecuador", source: "Al Jazeera" },
  { head: "Flash floods hit Portugal's Azores", source: "Al Jazeera" },
  { head: "Sri Lanka arrests 120 in online scam swoop", source: "The Straits Times" },
  { head: "Search resumes for missing flight MH370", source: "The Straits Times" },
  { head: "MI6 chief warns of 'catastrophic' AI risks", source: "ABC News" },
  { head: "Le Pen meets Meloni to build EU alliances", source: "Euronews" },
  { head: "Cyber-attack takes Greece tax site offline", source: "Euronews" },
  { head: "Gas workers find ancient tombs in Lima", source: "Euronews" },
  { head: "Britons freed after 18 years in Dubai jail", source: "BBC" },
  { head: "Chelsea rout Liverpool 3-0", source: "BBC" },
  { head: "Man Utd win first game under Pochettino", source: "BBC" },
  { head: "Georgia beat Texas 34-17 to win SEC title", source: "AP" },
  { head: "Indiana beat UCLA 31-21 for Big Ten crown", source: "AP" },
  { head: "Tornado hits Arkansas town, power cut", source: "National Weather Service" },
  { head: "Schumer will not seek re-election in 2028", source: "AP" },
  { head: "Bitcoin steadies near $45,000", source: "Reuters" },
  { head: "US employers cut 6,000 jobs in November", source: "Bureau of Labor Statistics" },
  { head: "Machado convoy attacked in Venezuela", source: "AP" },
  { head: "AI giants warn of encryption flaws", source: "Reuters" },
];

const MARKET_L1 = "CAC 8,347 -0.2% · DAX 25,917 +0.4% · FTSE 10,976 +0.5% · S&P 7,297 -1.5%";
const MARKET_L2 = "Nasdaq 24,187 -2.4% · Nikkei 59,945 -2.7% · Brent 91.63 -1.4% · Gold 3,783 +0.3%";

// ------------------------------------------------------------------ layout ---
const MX = 24;            // left margin
const CW = 976;           // content width (24..1000)
const COL_W = 480;        // brief column width
const COL2_X = 512;       // right brief column x

function drawMasthead(): void {
  hline(MX, 8, CW, INK);
  centerText("THE WORLD TODAY", 14, 7, INK, true);
  drawText("VOL. I - No. 340", MX, 70, 1, GREY, true);
  const right = "PRICE: ONE CAREFUL READ";
  drawText(right, 1000 - textW(right, 1), 70, 1, GREY, true);
  centerText("SUNDAY, 6 DECEMBER 2026", 68, 2, DRED, true);
  hline(MX, 90, CW, INK);
  hline(MX, 93, CW, RULE);
}

function drawLead(): void {
  const y = 100;
  drawText(LEAD_KICKER, MX, y, 2, RED, true);
  let hy = y + 22;
  for (const ln of LEAD_HEAD) {
    drawText(ln, MX, hy, 4, INK, true);
    hy += 30;
  }
  const deck = wrapText(LEAD_DECK, 48);
  let dy = hy + 8;
  for (const ln of deck) {
    drawText(ln, MX, dy, 2, INK);
    dy += 16;
  }
  drawText(LEAD_SOURCE, MX, dy + 8, 2, GREY, true);
  heroScene(616, y, 384, 200);
  drawText(LEAD_CAPTION, 616, y + 206, 1, GREY, true);
}

function drawMedium(): void {
  const y = 324;
  for (let i = 0; i < MEDIUM.length; i++) {
    const m = MEDIUM[i];
    const x = MX + i * 240;
    const w = 232;
    rect(x, y, w, 1, INK);
    rect(x, y + 123, w, 1, INK);
    miniScene(m.scene, x, y + 2, w, 36);
    drawText(m.kicker, x, y + 42, 1, RED, true);
    let hy = y + 54;
    for (const ln of m.head) {
      drawText(ln, x, hy, 2, INK, true);
      hy += 16;
    }
    drawText("Source: " + m.source, x, y + 106, 1, GREY);
  }
}

function drawBriefs(): void {
  const y0 = 456;
  drawText("THE WORLD IN BRIEF", MX, y0, 2, INK, true);
  const right = "SUNDAY 6 DECEMBER 2026";
  drawText(right, 1000 - textW(right, 2), y0, 2, DRED, true);
  hline(MX, y0 + 18, CW, INK);
  const startY = y0 + 26;
  const rows = 16;
  for (let i = 0; i < BRIEFS.length; i++) {
    const b = BRIEFS[i];
    const col = i < rows ? 0 : 1;
    const row = i % rows;
    const x = col === 0 ? MX : COL2_X;
    const y = startY + row * 26;
    drawText(b.head, x, y, 2, INK, true);
    drawText("Source: " + b.source + " - 6 December 2026", x, y + 15, 1, GREY);
  }
  // divider between the two brief columns
  vline(504, startY, rows * 26 - 4, RULE);
}

function drawMarkets(): void {
  const y = 906;
  hline(MX, y, CW, INK);
  drawText("MARKETS", MX, y + 8, 2, INK, true);
  drawText("CLOSE, 6 DECEMBER 2026", MX + textW("MARKETS ", 2), y + 8, 2, DRED, true);
  drawText(MARKET_L1, MX, y + 28, 2, INK);
  drawText(MARKET_L2, MX, y + 46, 2, INK);
}

function drawFooter(): void {
  const y = 972;
  hline(MX, y, CW, INK);
  centerText("ALL STORIES DATED 6 DECEMBER 2026 - SOURCES NAMED ON EVERY STORY - PAGE 1", y + 10, 2, GREY, true);
}

// --------------------------------------------------------------------- main ---
function main(): void {
  drawMasthead();
  drawLead();
  drawMedium();
  drawBriefs();
  drawMarkets();
  drawFooter();
  const png = encodePNG();
  fs.mkdirSync("/output", { recursive: true });
  fs.writeFileSync("/output/entry.png", png);
  fs.chmodSync("/output/entry.png", 0o644);
}

main();
