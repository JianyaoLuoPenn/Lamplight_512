// All scenery is drawn on a low-resolution pixel grid. No photographs or smoothing.
export type ArtScene = "entrance" | "reception" | "desk" | "lamp-desk" | "study-room" | "map";
export const FRONT_DESK_SPOT = { x: 220, y: 165, width: 120, height: 96 } as const;
type Ctx = CanvasRenderingContext2D;
const P = {
  ink: "#111a18",
  shadow: "#171d1b",
  green: "#243b31",
  leaf: "#3b5240",
  brown: "#38251d",
  wood: "#573a29",
  copper: "#966a45",
  gold: "#c49a52",
  amber: "#f0c674",
  paper: "#e8d8b5",
  stone: "#555648",
};
function r(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function poly(c: Ctx, points: number[][], color: string) {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) =>
    i ? c.lineTo(Math.round(x), Math.round(y)) : c.moveTo(Math.round(x), Math.round(y)),
  );
  c.closePath();
  c.fill();
}
function rand(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function glow(c: Ctx, x: number, y: number, size: number, power = 1, color = P.amber) {
  for (let i = 5; i > 0; i--) {
    const s = (size * i) / 5;
    c.globalAlpha = (0.018 + (5 - i) * 0.008) * power;
    poly(
      c,
      [
        [x - s, y - s / 3],
        [x - s * 0.75, y - s * 0.7],
        [x - s * 0.35, y - s],
        [x + s * 0.35, y - s],
        [x + s * 0.75, y - s * 0.7],
        [x + s, y - s / 3],
        [x + s, y + s / 3],
        [x + s * 0.7, y + s * 0.7],
        [x + s * 0.3, y + s],
        [x - s * 0.3, y + s],
        [x - s * 0.7, y + s * 0.7],
        [x - s, y + s / 3],
      ],
      color,
    );
  }
  c.globalAlpha = 1;
}
function brickWall(c: Ctx, x: number, y: number, w: number, h: number) {
  r(c, x, y, w, h, "#3d4036");
  for (let row = 0; row < h / 13; row++) {
    const yy = y + row * 13;
    for (let col = -1; col < w / 29; col++) {
      const xx = x + col * 29 + (row % 2 ? 14 : 0);
      const left = Math.max(x, xx);
      const right = Math.min(x + w, xx + 27);
      if (right > left) {
        r(
          c,
          left,
          yy,
          right - left,
          11,
          ["#494b3e", "#45473c", "#505044", "#41453b", "#535245"][
            Math.floor(rand(row * 99 + col) * 5)
          ],
        );
        if (rand(row * 9 + col) > 0.7)
          r(c, left + 2, yy + 1, Math.max(0, right - left - 4), 1, "#5c5b49");
      }
    }
  }
}
function books(c: Ctx, x: number, y: number, width: number, seed: number, scale = 1) {
  const colors = [
    "#635440",
    "#655b41",
    "#364a3e",
    "#774b35",
    "#777157",
    "#4d5660",
    "#8b6e40",
    "#4a322b",
    "#82634e",
  ];
  let cursor = x;
  for (let i = 0; cursor < x + width; i++) {
    const w = (3 + Math.floor(rand(i + seed) * 5)) * scale;
    const h = (11 + Math.floor(rand(i * 6 + seed) * 13)) * scale;
    r(c, cursor, y - h, w, h, colors[Math.floor(rand(i * 3 + seed) * colors.length)]);
    r(c, cursor + scale, y - h + 2 * scale, Math.max(scale, w - 2 * scale), scale, "#b09159");
    if (i % 3 === 0)
      r(c, cursor + scale, y - 4 * scale, Math.max(scale, w - 2 * scale), scale, "#a48a56");
    r(c, cursor + w - scale, y - h, scale, h, "#211e19");
    cursor += w + scale;
  }
}
function shelf(c: Ctx, x: number, y: number, w: number, h: number, seed = 0) {
  r(c, x - 3, y - 3, w + 6, h + 8, "#151b17");
  r(c, x, y, w, h, "#30261d");
  r(c, x, y, 5, h, "#654a31");
  r(c, x + w - 5, y, 5, h, "#463423");
  r(c, x, y, w, 5, "#856444");
  for (let yy = y + 36; yy < y + h; yy += 34) {
    books(c, x + 7, yy - 3, w - 15, seed + yy);
    r(c, x + 4, yy, w - 8, 5, "#705033");
    r(c, x + 4, yy + 5, w - 8, 2, "#1d1d17");
    r(c, x + 4, yy, w - 8, 1, "#94714a");
  }
  r(c, x - 3, y + h, w + 6, 6, "#503c2a");
}
function smallLamp(c: Ctx, x: number, y: number, on = true, color = "#41644b", brightness = 1) {
  if (on) glow(c, x, y + 3, 28, 1.2 * brightness);
  r(c, x - 6, y + 11, 13, 3, "#906a37");
  r(c, x - 3, y + 9, 7, 2, "#c49a52");
  r(c, x, y - 3, 2, 12, "#c49a52");
  r(c, x - 10, y - 7, 21, 7, color);
  r(c, x - 7, y - 10, 15, 3, color);
  if (brightness < 1) {
    c.save();
    c.globalAlpha = (1 - brightness) * .5;
    r(c, x - 10, y - 10, 21, 10, "#071b14");
    c.restore();
  }
  r(c, x - 8, y - 7, 15, 2, "#66906a");
  r(c, x - 10, y, 21, 2, on ? P.amber : "#7a784a");
  r(c, x + 8, y + 2, 1, 8, "#c49a52");
}
function person(c: Ctx, x: number, y: number, color = "#626d52", t = 0) {
  const bob = Math.floor(t / 850) % 2;
  r(c, x - 5, y - 18 + bob, 11, 6, "#34271e");
  r(c, x - 6, y - 14 + bob, 12, 10, "#ba946a");
  r(c, x - 6, y - 17 + bob, 12, 5, "#483629");
  r(c, x - 3, y - 9 + bob, 1, 1, "#30271e");
  r(c, x + 3, y - 9 + bob, 1, 1, "#30271e");
  r(c, x - 8, y - 3, 16, 16, color);
  r(c, x - 9, y + 1, 3, 9, "#ba946a");
  r(c, x + 7, y + 1, 3, 9, "#ba946a");
  r(c, x - 6, y + 13, 5, 8, "#302c25");
  r(c, x + 2, y + 13, 5, 8, "#302c25");
}
function windowArt(c: Ctx, x: number, y: number, w: number, h: number, on = true) {
  r(c, x - 4, y + 8, w + 8, h - 8, "#282b25");
  poly(
    c,
    [
      [x, y + 12],
      [x + 5, y + 12],
      [x + 5, y + 5],
      [x + w / 2 - 4, y + 5],
      [x + w / 2 - 4, y],
      [x + w / 2 + 4, y],
      [x + w / 2 + 4, y + 5],
      [x + w - 5, y + 5],
      [x + w - 5, y + 12],
      [x + w, y + 12],
      [x + w, y + h],
      [x, y + h],
    ],
    on ? "#a07b40" : "#31463c",
  );
  r(c, x + 4, y + 16, w - 8, h - 21, on ? "#c49a52" : "#3e594b");
  r(c, x + 6, y + 18, 5, h - 25, on ? "#dfb568" : "#627060");
  r(c, x + w / 2 - 2, y + 5, 4, h - 5, "#373829");
  r(c, x, y + h * 0.5, w, 4, "#373829");
  r(c, x - 6, y + h, w + 12, 5, "#65614b");
  if (on) glow(c, x + w / 2, y + h * 0.55, w * 1.8, 0.65);
}
function lantern(c: Ctx, x: number, y: number, t: number) {
  glow(c, x, y + 12, 64, 1.2 + Math.sin(t / 600) * 0.1);
  r(c, x - 3, y - 13, 6, 12, "#171f1a");
  r(c, x - 10, y - 3, 20, 4, "#151b17");
  r(c, x - 13, y + 1, 26, 4, "#242c22");
  r(c, x - 10, y + 5, 20, 24, "#bb8d43");
  r(c, x - 6, y + 6, 12, 21, "#f0c674");
  r(c, x - 3, y + 9, 6, 15, "#ffe2a1");
  r(c, x - 11, y + 5, 3, 26, "#30372a");
  r(c, x + 8, y + 5, 3, 26, "#30372a");
  r(c, x - 13, y + 29, 26, 4, "#202820");
  r(c, x - 8, y + 33, 16, 4, "#242c22");
}
function ivy(c: Ctx, x: number, y: number, height: number, seed: number) {
  for (let i = 0; i < height; i += 4) {
    const xx = x + Math.sin(i / 20 + seed) * 8;
    r(c, xx, y + i, 2, 7, "#414a2b");
    const side = i % 8 ? 1 : -1;
    r(
      c,
      xx + side * 4,
      y + i,
      7,
      4,
      ["#354a33", "#40573a", "#4f6040", "#2e4231"][Math.floor(rand(i + seed) * 4)],
    );
    r(c, xx + side * 3, y + i + 3, 4, 3, "#3b5034");
  }
}
function entrance(c: Ctx, t: number, opening: number) {
  r(c, 0, 0, 800, 560, "#17221d");
  for (let i = 0; i < 65; i++)
    r(c, rand(i) * 800, rand(i + 99) * 300, 1, 1, i % 4 ? "#617363" : "#b7ac7d");
  // Distant trees, in stepped silhouettes.
  for (let j = 0; j < 12; j++) {
    const x = j < 6 ? j * 32 : 640 + (j - 6) * 32;
    const y = 60 + rand(j) * 70;
    r(c, x + 16, y, 8, 440 - y, "#1c2c25");
    for (let k = 0; k < 6; k++)
      poly(
        c,
        [
          [x + 20, y + k * 38],
          [x - 28 - k * 5, y + 70 + k * 38],
          [x + 68 + k * 5, y + 70 + k * 38],
        ],
        j % 2 ? "#213329" : "#24372d",
      );
  }
  // Building silhouette, cornice and masonry.
  r(c, 121, 131, 558, 336, "#232c24");
  brickWall(c, 139, 133, 522, 331);
  r(c, 128, 125, 544, 10, "#696650");
  r(c, 135, 115, 530, 10, "#4b4d3d");
  r(c, 145, 111, 510, 4, "#7b7357");
  for (let x = 145; x < 655; x += 21) {
    r(c, x, 98, 13, 15, "#565947");
    r(c, x + 2, 99, 9, 2, "#74725a");
  }
  // Central raised gable.
  poly(
    c,
    [
      [271, 127],
      [271, 101],
      [289, 101],
      [289, 86],
      [308, 86],
      [308, 70],
      [330, 70],
      [330, 53],
      [352, 53],
      [352, 39],
      [375, 39],
      [375, 25],
      [425, 25],
      [425, 39],
      [448, 39],
      [448, 53],
      [470, 53],
      [470, 70],
      [492, 70],
      [492, 86],
      [511, 86],
      [511, 101],
      [529, 101],
      [529, 127],
    ],
    "#4d5142",
  );
  poly(
    c,
    [
      [287, 125],
      [287, 108],
      [307, 108],
      [307, 91],
      [330, 91],
      [330, 75],
      [353, 75],
      [353, 60],
      [377, 60],
      [377, 45],
      [423, 45],
      [423, 60],
      [447, 60],
      [447, 75],
      [470, 75],
      [470, 91],
      [493, 91],
      [493, 108],
      [513, 108],
      [513, 125],
    ],
    "#393f34",
  );
  r(c, 389, 62, 22, 29, "#777252");
  r(c, 395, 66, 10, 22, "#a2925d");
  r(c, 385, 72, 30, 7, "#a2925d");
  // Facade upper windows.
  for (const x of [174, 240, 526, 592]) windowArt(c, x, 158, 32, 69, true);
  for (const x of [174, 240, 526, 592]) windowArt(c, x, 284, 32, 104, x !== 240);
  r(c, 138, 248, 524, 7, "#32392e");
  r(c, 136, 242, 528, 6, "#65614b");
  r(c, 140, 255, 520, 2, "#766c50");
  // Buttresses.
  for (const x of [145, 289, 499, 641]) {
    r(c, x - 5, 135, 18, 315, "#30392f");
    r(c, x - 3, 137, 12, 309, "#62604b");
    r(c, x, 138, 3, 305, "#747056");
    for (let y = 155; y < 440; y += 30) r(c, x - 3, y, 12, 2, "#3b4235");
    r(c, x - 8, 429, 24, 23, "#565643");
    r(c, x - 10, 449, 28, 7, "#736b4e");
  }
  // Stepped stone arch, with individual voussoirs.
  poly(
    c,
    [
      [308, 449],
      [308, 272],
      [316, 272],
      [316, 249],
      [326, 249],
      [326, 230],
      [339, 230],
      [339, 213],
      [357, 213],
      [357, 200],
      [378, 200],
      [378, 192],
      [422, 192],
      [422, 200],
      [443, 200],
      [443, 213],
      [461, 213],
      [461, 230],
      [474, 230],
      [474, 249],
      [484, 249],
      [484, 272],
      [492, 272],
      [492, 449],
    ],
    "#77715a",
  );
  poly(
    c,
    [
      [322, 449],
      [322, 275],
      [330, 275],
      [330, 252],
      [342, 252],
      [342, 234],
      [358, 234],
      [358, 220],
      [379, 220],
      [379, 210],
      [421, 210],
      [421, 220],
      [442, 220],
      [442, 234],
      [458, 234],
      [458, 252],
      [470, 252],
      [470, 275],
      [478, 275],
      [478, 449],
    ],
    "#292d24",
  );
  for (let i = 0; i < 9; i++) {
    r(c, 309, 279 + i * 19, 12, 2, "#4b4d3c");
    r(c, 479, 279 + i * 19, 12, 2, "#4b4d3c");
  }
  for (const [x, y] of [
    [322, 252],
    [334, 232],
    [350, 216],
    [374, 202],
    [420, 202],
    [442, 216],
    [457, 232],
    [469, 252],
  ])
    r(c, x, y, 3, 12, "#3e4537");
  // Glowing arch fanlight.
  poly(
    c,
    [
      [333, 284],
      [333, 265],
      [341, 265],
      [341, 249],
      [355, 249],
      [355, 235],
      [377, 235],
      [377, 226],
      [423, 226],
      [423, 235],
      [445, 235],
      [445, 249],
      [459, 249],
      [459, 265],
      [467, 265],
      [467, 284],
    ],
    "#ad8245",
  );
  poly(
    c,
    [
      [342, 280],
      [342, 267],
      [351, 267],
      [351, 253],
      [367, 253],
      [367, 242],
      [390, 242],
      [390, 237],
      [410, 237],
      [410, 242],
      [433, 242],
      [433, 253],
      [449, 253],
      [449, 267],
      [458, 267],
      [458, 280],
    ],
    "#dfb566",
  );
  r(c, 397, 233, 6, 52, "#4c422b");
  r(c, 334, 274, 132, 5, "#51412a");
  poly(
    c,
    [
      [398, 281],
      [358, 244],
      [362, 240],
      [402, 277],
    ],
    "#5c482c",
  );
  poly(
    c,
    [
      [398, 277],
      [438, 240],
      [442, 244],
      [402, 281],
    ],
    "#5c482c",
  );
  // The doorway opens into light, not a loading screen.
  r(c, 330, 288, 140, 155, opening ? "#f2d697" : "#2d231b");
  if (opening) {
    glow(c, 400, 366, 130, opening * 2);
    poly(
      c,
      [
        [334, 442],
        [466, 442],
        [550, 546],
        [250, 546],
      ],
      `rgba(240,198,116,${opening * 0.16})`,
    );
  }
  const dw = 65 * (1 - opening * 0.91);
  for (const side of [0, 1]) {
    const x = side ? 470 - dw : 330;
    r(c, x, 288, dw, 155, "#3a271c");
    r(c, x + 3, 291, dw - 6, 149, "#634329");
    r(c, x + 5, 293, Math.max(0, dw - 11), 3, "#9b7141");
    if (dw > 20) {
      for (const y of [300, 363]) {
        r(c, x + 8, y, dw - 16, 57, "#30251b");
        r(c, x + 11, y + 3, dw - 22, 51, "#6b472c");
        r(c, x + 14, y + 5, dw - 28, 2, "#93683a");
        r(c, x + 14, y + 9, 2, 39, "#765333");
      }
      r(c, side ? x + 8 : x + dw - 12, 356, 5, 12, "#c49a52");
      r(c, side ? x + 9 : x + dw - 11, 357, 2, 4, "#f0c674");
    }
  }
  if (opening < 0.2) r(c, 397, 286, 6, 159, "#31261c");
  // Brass nameplate, etched label.
  r(c, 323, 149, 154, 31, "#242e24");
  r(c, 326, 151, 148, 25, "#8e7445");
  r(c, 329, 154, 142, 19, "#2f382b");
  r(c, 331, 155, 138, 1, "#c49a52");
  c.font = "9px monospace";
  c.textAlign = "center";
  c.fillStyle = "#d5b879";
  c.fillText("LAMPLIGHT LIBRARY", 400, 168);
  for (const x of [259, 541]) lantern(c, x, 268, t + x);
  for (const [x, y, h] of [
    [150, 125, 170],
    [167, 135, 100],
    [629, 128, 215],
    [648, 155, 170],
    [287, 199, 70],
  ])
    ivy(c, x, y, h, x);
  // Stone steps and cobblestone foreground.
  r(c, 310, 442, 180, 9, "#77705a");
  r(c, 301, 451, 198, 9, "#4b4e3d");
  r(c, 294, 460, 212, 9, "#6a6550");
  r(c, 285, 469, 230, 10, "#3a4436");
  r(c, 277, 479, 246, 5, "#777055");
  for (let row = 0; row < 8; row++) {
    const y = 483 + row * 10;
    const left = 250 - row * 18;
    const width = 300 + row * 36;
    for (let i = 0; i < width / 27; i++)
      r(
        c,
        left + i * 27 + (row % 2) * 12,
        y,
        24,
        7,
        ["#3d4738", "#434a3a", "#4c503d", "#51513c"][Math.floor(rand(i + row * 20) * 4)],
      );
  }
  // Low hedges and individual leaves.
  for (let i = 0; i < 250; i++) {
    const x = rand(i + 800) * 800;
    const y = 433 + rand(i + 900) * 62;
    if (x < 280 || x > 520)
      r(
        c,
        x,
        y,
        4 + rand(i) * 9,
        3 + rand(i + 1) * 6,
        ["#243829", "#2d422e", "#364a31", "#415238"][i % 4],
      );
  }
  for (let i = 0; i < 28; i++) {
    const x = rand(i + 90) * 780 + 10;
    const y = 480 + rand(i + 13) * 74;
    r(c, x, y, 4, 2, i % 3 ? "#8a703d" : "#b18a46");
    r(c, x + 2, y - 1, 2, 4, "#6c5a33");
  }
  // Floating motes, deliberately square.
  for (let i = 0; i < 14; i++) {
    const x = 220 + rand(i + 44) * 360 + Math.sin(t / 2300 + i) * 5;
    const y = 190 + ((((rand(i + 9) * 330 - (t / 160) * ((i % 3) + 1)) % 330) + 330) % 330);
    c.globalAlpha = 0.2 + Math.sin(t / 700 + i) * 0.15;
    r(c, x, y, 1, 2, P.amber);
  }
  c.globalAlpha = 1;
}
function frontDesk(c: Ctx, t: number, color = "#41644b", brightness = 1) {
  c.save();
  c.translate(400, 264);
  c.scale(3, 3);
  person(c, 0, 0, "#5f7355", t);
  r(c, -4, -10, 4, 1, "#d5b771");
  r(c, 1, -10, 4, 1, "#d5b771");
  r(c, 0, -9, 1, 1, "#d5b771");
  r(c, Math.floor(t / 1100) % 2 ? 5 : 3, 10, 5, 3, "#ba946a");
  c.restore();
  r(c, 345, 309, 110, 3, "#b19c6a");
  r(c, 246, 308, 309, 14, "#9c7041");
  r(c, 240, 319, 321, 8, "#b08750");
  r(c, 248, 327, 305, 99, "#4f3524");
  r(c, 259, 336, 283, 78, "#2f281e");
  for (let x = 266; x < 533; x += 88) {
    r(c, x, 342, 79, 65, "#62432c");
    r(c, x + 4, 346, 71, 57, "#513925");
    r(c, x + 7, 349, 65, 2, "#80603a");
  }
  r(c, 245, 424, 312, 10, "#302a1e");
  smallLamp(c, 282, 299, true, color, brightness);
  books(c, 476, 307, 47, 92, 0.8);
  r(c, 371, 301, 40, 6, "#d5c196");
  r(c, 390, 299, 2, 9, "#635139");
  glow(c, 400, 310, 170, 0.5);
}

let frontDeskSprite: HTMLCanvasElement | undefined;
function distantFrontDesk(c: Ctx, t: number) {
  if (!frontDeskSprite) {
    frontDeskSprite = document.createElement("canvas");
    frontDeskSprite.width = 340;
    frontDeskSprite.height = 260;
  }
  const sprite = frontDeskSprite.getContext("2d")!;
  sprite.clearRect(0, 0, 340, 260);
  sprite.save();
  sprite.translate(-230, -190);
  frontDesk(sprite, t);
  sprite.restore();
  // Reuse the reception artwork at a distance without softening its pixel edges.
  c.imageSmoothingEnabled = false;
  const { x, y, width, height } = FRONT_DESK_SPOT;
  c.drawImage(frontDeskSprite, x, y, width, height);
}

function reception(c: Ctx, t: number, color?: string, brightness = 1) {
  r(c, 0, 0, 800, 500, "#1b241e");
  brickWall(c, 0, 0, 800, 320);
  r(c, 0, 0, 800, 16, "#3a3626");
  for (const x of [10, 155, 510, 655]) shelf(c, x, 56, 126, 240, x);
  windowArt(c, 313, 35, 175, 228, false);
  r(c, 399, 45, 3, 214, "#777158");
  for (let y = 90; y < 250; y += 50) r(c, 320, y, 161, 3, "#777158");
  // Clock built from stepped geometry.
  poly(
    c,
    [
      [371, 26],
      [381, 16],
      [419, 16],
      [429, 26],
      [435, 26],
      [435, 64],
      [425, 75],
      [375, 75],
      [365, 64],
      [365, 26],
    ],
    "#2b291e",
  );
  r(c, 374, 24, 53, 42, "#ba9d65");
  r(c, 380, 20, 41, 50, "#ba9d65");
  r(c, 397, 29, 4, 23, "#483b26");
  r(c, 399, 48, 18, 3, "#483b26");
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    r(c, 400 + Math.sin(a) * 20, 46 - Math.cos(a) * 20, 2, 3, "#695431");
  }
  // Perspective floorboards.
  r(c, 0, 311, 800, 189, "#473522");
  for (let y = 312; y < 500; y += 15) {
    r(c, 0, y, 800, 2, "#2a291c");
    r(c, 0, y + 2, 800, 1, "#6a4c2d");
  }
  for (let i = -12; i < 24; i++)
    poly(
      c,
      [
        [400 + i * 20, 310],
        [401 + i * 20, 310],
        [400 + i * 55, 500],
        [398 + i * 55, 500],
      ],
      "#29281c",
    );
  for (let i = 0; i < 100; i++)
    r(c, rand(i) * 800, 315 + rand(i + 70) * 180, 10 + rand(i + 2) * 30, 1, "#59422a");
  for (const x of [170, 600]) {
    person(c, x, 276, x === 170 ? "#68704e" : "#67617a", t);
    r(c, x - 51, 286, 103, 9, "#82603a");
    r(c, x - 46, 295, 8, 26, "#382b1e");
    r(c, x + 38, 295, 8, 26, "#382b1e");
    smallLamp(c, x + 25, 276);
    r(c, x - 22, 282, 26, 3, P.paper);
  }
  frontDesk(c, t, color, brightness);
}
function desk(c: Ctx, t: number, on: number, hasFrontDesk = false, studyRoom = false, lightColor = P.amber) {
  r(c, 0, 0, 800, 500, "#151f1b");
  for (const x of [0, 154, 308, 462, 616, 770]) shelf(c, x, -14, 139, 230, x + 19);
  if (studyRoom) {
    r(c, 316, 0, 168, 211, "#232e24");
    windowArt(c, 332, 4, 136, 193, false);
    r(c, 397, 9, 5, 181, "#796e4d");
    for (const y of [62, 121, 178]) r(c, 337, y, 126, 3, "#796e4d");
  }
  if (hasFrontDesk || studyRoom) {
    // An uninterrupted aisle grounds the reception counter between the shelves
    // and the foreground study desk, rather than framing it in the back wall.
    r(c, 0, 230, 800, 90, "#3b3324");
    r(c, 0, 230, 800, 3, "#1c241b");
    for (const y of [240, 252, 267, 285, 306]) {
      r(c, 0, y, 800, 2, "#25281d");
      r(c, 0, y + 2, 800, 1, "#5b462d");
    }
    for (let i = -14; i <= 14; i++) {
      poly(
        c,
        [
          [400 + i * 30, 230],
          [401 + i * 30, 230],
          [400 + i * 55, 320],
          [398 + i * 55, 320],
        ],
        "#28291e",
      );
    }
    for (let i = 0; i < 100; i++) {
      r(c, rand(i + 430) * 800, 235 + rand(i + 580) * 78, 4 + rand(i + 710) * 20, 1, "#4d3d28");
    }
    // Stepped contact shadows attach the counter's base to the floorboards.
    poly(
      c,
      [
        [219, 254],
        [339, 254],
        [352, 263],
        [342, 268],
        [223, 268],
        [212, 262],
      ],
      "#22251b",
    );
    r(c, 227, 259, 108, 4, "#171e17");
    if (hasFrontDesk) distantFrontDesk(c, t);
    else
      for (const x of [175, 625]) {
        person(c, x, 247, x === 175 ? "#66724e" : "#6d6677", t);
        r(c, x - 34, 257, 69, 6, "#8a633c");
        r(c, x - 28, 263, 5, 17, "#3b3021");
        r(c, x + 24, 263, 5, 17, "#3b3021");
        r(c, x - 13, 253, 20, 4, "#c4b389");
        smallLamp(c, x + 22, 247);
      }
  } else {
    r(c, 0, 210, 800, 14, "#2d2f23");
    r(c, 0, 224, 800, 100, "#20271f");
    for (let x = 0; x < 800; x += 102) {
      r(c, x, 230, 4, 86, "#313729");
      r(c, x + 6, 235, 86, 2, "#39402d");
    }
  }
  // The warm, broad desktop, with individual woodgrain pixels.
  poly(
    c,
    [
      [80, 320],
      [720, 320],
      [800, 399],
      [800, 500],
      [0, 500],
      [0, 399],
    ],
    "#503822",
  );
  r(c, 0, 400, 800, 100, "#5c4027");
  for (let y = 330; y < 500; y += 28) r(c, 0, y, 800, 2, "#372d1e");
  for (let i = 0; i < 230; i++) {
    const x = rand(i + 800) * 800,
      y = 330 + rand(i + 2) * 170;
    r(c, x, y, 4 + rand(i + 3) * 55, 1, i % 3 ? "#725031" : "#3d3020");
  }
  r(c, 0, 487, 800, 5, "#8c6237");
  r(c, 0, 494, 800, 6, "#30291d");
  // Stacks of old books.
  for (let i = 0; i < 4; i++) {
    const x = 170 + (i % 2) * 5,
      y = 388 - i * 13;
    r(c, x, y, 108, 12, ["#435441", "#714b36", "#8d7549", "#3c5947"][i]);
    r(c, x + 4, y + 2, 93, 7, "#b3a27a");
    r(c, x, y + 10, 108, 2, "#b29359");
    r(c, x + 98, y + 1, 7, 9, "#3c3425");
  }
  r(c, 189, 336, 76, 3, "#b39159");
  // Open notebook, pixel-stepped perspective.
  poly(
    c,
    [
      [257, 378],
      [367, 370],
      [414, 379],
      [517, 377],
      [548, 451],
      [420, 453],
      [384, 447],
      [260, 457],
      [242, 451],
    ],
    "#30291e",
  );
  poly(
    c,
    [
      [258, 375],
      [367, 367],
      [398, 376],
      [401, 445],
      [381, 441],
      [250, 451],
    ],
    "#c8b58a",
  );
  poly(
    c,
    [
      [401, 376],
      [428, 372],
      [510, 375],
      [537, 444],
      [415, 447],
      [401, 445],
    ],
    "#ddcca2",
  );
  r(c, 397, 376, 3, 66, "#9c835c");
  for (let i = 0; i < 7; i++) {
    r(c, 270 + i * 1.5, 388 + i * 7, 80 - (i % 3) * 12, 1, "#938567");
    r(c, 419 + i * 2, 390 + i * 7, 72 - (i % 2) * 14, 1, "#a09370");
  }
  poly(
    c,
    [
      [462, 401],
      [466, 398],
      [494, 439],
      [490, 442],
    ],
    "#28312b",
  );
  r(c, 490, 439, 4, 7, "#c49a52");
  // Scattered notes.
  poly(
    c,
    [
      [560, 366],
      [616, 361],
      [634, 408],
      [577, 414],
    ],
    "#a8946e",
  );
  for (let i = 0; i < 4; i++) r(c, 574 + i * 2, 375 + i * 6, 32, 1, "#6d6b50");
  // Illumination stays pixel-stepped; the lamp's discussion level sets its strength.
  if (on > 0) {
    for (let i = 5; i > 0; i--) {
      const w = 95 + i * 29;
      c.globalAlpha = on * 0.04;
      poly(
        c,
        [
          [354 - i * 7, 230],
          [446 + i * 7, 230],
          [400 + w, 419 + i * 6],
          [400 + w - 15, 451 + i * 4],
          [400 - w + 15, 451 + i * 4],
          [400 - w, 419 + i * 6],
        ],
        lightColor,
      );
    }
    c.globalAlpha = 1;
    glow(c, 400, 380, 240, on * 1.5, lightColor);
    for (let i = 0; i < 25; i++) {
      const xx = 245 + rand(i + 8) * 310 + Math.sin(t / 1700 + i) * 5;
      const yy = 240 + ((((rand(i) * 200 - t / 130) % 200) + 200) % 200);
      c.globalAlpha = on * (0.15 + rand(i + 8) * 0.4);
      r(c, xx, yy, i % 4 ? 1 : 2, 2, lightColor);
    }
    c.globalAlpha = 1;
  } else {
    c.globalAlpha = 0.28;
    r(c, 0, 0, 800, 500, "#0d1714");
    c.globalAlpha = 1;
  }
}
function map(c: Ctx, t: number, floor: number) {
  const W = 600,
    H = 620;
  r(c, 0, 0, W, H, "#18231d");
  // Stone perimeter and inlaid floor.
  r(c, 30, 40, 540, 538, "#6d674a");
  r(c, 35, 45, 530, 528, "#2b3326");
  r(c, 42, 52, 516, 514, "#463c29");
  for (let y = 55; y < 565; y += 13) {
    r(c, 43, y, 513, 1, "#2c2c20");
    for (let x = 44; x < 556; x += 40) r(c, x + (y % 2 ? 15 : 0), y + 1, 1, 12, "#302e20");
  }
  for (let i = 0; i < 280; i++)
    r(
      c,
      45 + rand(i) * 505,
      55 + rand(i + 5) * 505,
      3 + rand(i + 3) * 12,
      1,
      i % 3 ? "#51452e" : "#3a3526",
    );
  // Windows.
  for (const x of [92, 250, 408]) {
    r(c, x, 40, 72, 9, "#83917a");
    r(c, x + 3, 40, 66, 4, "#3a5547");
    for (let z = x + 15; z < x + 72; z += 18) r(c, z, 40, 2, 9, "#1d2b22");
  }
  // Long shelves create readable corridors.
  const shifts = floor === 2 ? 8 : floor === 3 ? -7 : 0;
  for (const y of [188, 332, 448])
    for (const x of [75 + shifts, 237 + shifts, 400 + shifts]) {
      const width = x === 237 + shifts ? 94 : 116;
      r(c, x + 3, y + 5, width, 25, "#1d261d");
      r(c, x, y, width, 20, "#644a30");
      r(c, x + 3, y + 3, width - 6, 12, "#2a2c1e");
      for (let i = 0; i < (width - 10) / 4.4; i++)
        r(
          c,
          x + 5 + i * 4.4,
          y + 4,
          3,
          10,
          ["#7f6741", "#45573b", "#8c714a", "#654632", "#56604a"][i % 5],
        );
      r(c, x, y, width, 2, "#9b7544");
      r(c, x, y + 18, width, 3, "#89633b");
    }
  // Table furniture is rendered from the same occupancy records on both maps.
  // Study rooms along right edge and a staircase.
  r(c, 527, 220, 29, 124, "#283426");
  r(c, 526, 220, 3, 52, "#81764d");
  r(c, 526, 295, 3, 48, "#81764d");
  for (let i = 0; i < 8; i++) {
    r(c, 64 + i * 5, 510 + i * 5, 67 - i * 5, 6, "#80704a");
    r(c, 64 + i * 5, 516 + i * 5, 67 - i * 5, 2, "#343827");
  }
  r(c, 247, 543, 106, 23, "#313829");
  r(c, 270, 552, 60, 5, "#b29b62");
  // Plants at the corners.
  for (const [x, y] of [
    [58, 64],
    [538, 65],
    [541, 550],
    [56, 470],
  ]) {
    r(c, x - 5, y + 5, 13, 10, "#775238");
    for (let i = 0; i < 10; i++)
      r(
        c,
        x - 10 + rand(i + x) * 25,
        y - 12 + rand(i + y) * 25,
        7,
        6,
        ["#345035", "#4d613c", "#627047"][i % 3],
      );
  }
  // Pixel lettering is a part of the miniature.
  c.textAlign = "center";
  c.font = "8px monospace";
  c.fillStyle = "#a59a6d";
  c.fillText("WINDOW READING", 300, 88);
  c.fillText(
    floor === 2
      ? "THE RESEARCH COLLECTION"
      : floor === 3
        ? "THE QUIET STACKS"
        : "THE CENTRAL STACKS",
    300,
    320,
  );
  c.fillText("ENTRANCE", 300, 587);
  glow(c, 300, 545, 48, 0.35 + Math.sin(t / 900) * 0.05);
}

export function drawScene(c: Ctx, scene: ArtScene, t: number, value: number, lightColor?: string) {
  c.imageSmoothingEnabled = false;
  if (scene === "entrance") entrance(c, t, value);
  if (scene === "reception") reception(c, t, lightColor, value);
  if (scene === "desk") desk(c, t, value, false, false, lightColor);
  if (scene === "lamp-desk") desk(c, t, value, true, false, lightColor);
  if (scene === "study-room") desk(c, t, value, false, true, lightColor);
  if (scene === "map") map(c, t, value);
}
