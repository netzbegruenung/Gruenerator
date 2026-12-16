/**
 * The empty creator's phone: three 90s pixel games on a 96 × 202 canvas (design „Kandidat*innen-
 * Seite: Empty State“). Each plays itself; a tap, the arrow keys or space take over for a while.
 * Snake eats the letters of HELLO WORLD, the cargo bike jumps cones and collects sunflowers,
 * the ball knocks bricks out of HELLO WORLD that grow back.
 */

export type PixelGameId = 'snake' | 'lastenrad' | 'bloecke';

export const PIXEL_GAMES: readonly PixelGameId[] = ['snake', 'lastenrad', 'bloecke'];

export const PIXEL_W = 96;
export const PIXEL_H = 202;

type Vec = [number, number];

const GLYPHS: Record<string, string> = {
  A: '0E11111F111111',
  B: '1E11111E11111E',
  C: '0E11101010110E',
  D: '1E11111111111E',
  E: '1F10101E10101F',
  F: '1F10101E101010',
  G: '0E11101711110F',
  H: '1111111F111111',
  I: '0E04040404040E',
  J: '0702020202120C',
  K: '11121418141211',
  L: '1010101010101F',
  M: '111B1515111111',
  N: '11191513111111',
  O: '0E11111111110E',
  P: '1E11111E101010',
  Q: '0E11111115120D',
  R: '1E11111E141211',
  S: '0F10100E01011E',
  T: '1F040404040404',
  U: '1111111111110E',
  V: '11111111110A04',
  W: '11111115151B11',
  X: '11110A040A1111',
  Y: '11110A04040404',
  Z: '1F01020408101F',
  Ä: '0A000E111F1111',
  Ö: '0A000E1111110E',
  Ü: '0A00111111110E',
  ß: '0E111216111116',
  '-': '0000001F000000',
  '!': '04040404040004',
  '0': '0E11131519110E',
  '1': '040C040404040E',
  '2': '0E11010204081F',
  '3': '1F02040201110E',
  '4': '02060A121F0202',
  '5': '1F101E0101110E',
  '6': '0608101E11110E',
  '7': '1F010204080808',
  '8': '0E11110E11110E',
  '9': '0E11110F01020C',
};

interface Snake {
  body: Vec[];
  dir: Vec;
  got: number;
  t: number;
  win: number;
  manual: number;
  food: Vec;
}

interface Bike {
  t: number;
  x: number;
  y: number;
  v: number;
  pts: number;
  hit: number;
  obs: number[];
  fl: number[];
  manual: number;
}

interface Brick {
  x: number;
  y: number;
  s: number;
  c: string;
  off: number;
}

interface Wall {
  key: string;
  bricks: Brick[];
  bits: { x: number; y: number; vx: number; vy: number; c: string }[];
  ball: { x: number; y: number; vx: number; vy: number };
  pad: number;
  aim: number | null;
  manual: number;
  t: number;
}

/** The second line the games spell: the first name in pixel letters, else WORLD. */
export function greetingWord(firstName: string | null): string {
  const name = (firstName ?? '')
    .toUpperCase()
    .replace(/[^A-ZÄÖÜß-]/g, '')
    .slice(0, 10);
  return name || 'WORLD';
}

const KEY_DIRS: Record<string, Vec> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function fit(word: string) {
  return Math.max(1, Math.min(3, Math.floor(92 / (word.length * 6 - 1))));
}

export class PixelGames {
  private s!: Snake;
  private b!: Bike;
  private w!: Wall;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    readonly game: PixelGameId,
    private readonly words: readonly [string, string]
  ) {
    if (game === 'snake') this.snakeInit();
    else if (game === 'lastenrad') this.bikeInit();
    else this.wallInit();
  }

  step() {
    if (this.game === 'snake') this.snakeStep();
    else if (this.game === 'lastenrad') this.bikeStep();
    else this.wallStep();
  }

  draw() {
    if (this.game === 'snake') this.snakeDraw();
    else if (this.game === 'lastenrad') this.bikeDraw();
    else this.wallDraw();
  }

  /** A tap at (x, y) in canvas pixels. */
  tap(x: number, y: number) {
    if (this.game === 'lastenrad') {
      this.b.manual = 360;
      this.bikeJump();
    } else if (this.game === 'bloecke') {
      this.w.manual = 240;
      this.w.aim = x;
    } else {
      const h = this.s.body[0]!;
      const dx = x - (4 + h[0] * 4);
      const dy = y - (66 + h[1] * 4);
      this.steer(this.s.dir[0] ? [0, dy < 0 ? -1 : 1] : [dx < 0 ? -1 : 1, 0]);
    }
  }

  /** The pointer moving over the canvas: only the paddle follows it. */
  hover(x: number) {
    if (this.game === 'bloecke') this.tap(x, 0);
  }

  /** True when the key was the game's. */
  key(key: string): boolean {
    const d = KEY_DIRS[key];
    if (!d && key !== ' ' && key !== 'Enter') return false;
    if (this.game === 'snake' && d) this.steer(d);
    if (this.game === 'lastenrad') this.tap(0, 0);
    if (this.game === 'bloecke' && d)
      this.tap(Math.max(13, Math.min(83, this.w.pad + d[0] * 14)), 0);
    return true;
  }

  // ---------- drawing ----------

  private eachPixel(
    str: string,
    x: number,
    y: number,
    s: number,
    fn: (px: number, py: number, i: number) => void
  ) {
    let i = 0;
    for (const ch of str) {
      const g = GLYPHS[ch];
      if (g)
        for (let r = 0; r < 7; r++) {
          const bits = parseInt(g.substring(r * 2, r * 2 + 2), 16);
          for (let c = 0; c < 5; c++) if (bits & (16 >> c)) fn(x + (i * 6 + c) * s, y + r * s, i);
        }
      i++;
    }
  }

  private px(x: number, y: number, w: number, h: number, c: string) {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  private type(str: string, y: number, s: number, c: string, x?: number) {
    const w = (str.length * 6 - 1) * s;
    const x0 = x ?? Math.round((PIXEL_W - w) / 2);
    this.eachPixel(str, x0, y, s, (a, b) => this.px(a, b, s, s, c));
  }

  private line(x0: number, y0: number, x1: number, y1: number, c: string, t = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++)
      this.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t, t, c);
  }

  private disc(cx: number, cy: number, r: number, c: string) {
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y + r * 0.6));
      this.px(cx - w, cy + y, w * 2 + 1, 1, c);
    }
  }

  // ---------- Snake: eats the letters of HELLO WORLD ----------

  private snakeInit() {
    this.s = {
      body: [
        [6, 14],
        [5, 14],
        [4, 14],
        [3, 14],
        [2, 14],
        [2, 15],
        [2, 16],
        [2, 17],
      ],
      dir: [1, 0],
      got: 5,
      t: 0,
      win: 0,
      manual: 0,
      food: [15, 8],
    };
  }

  private snakeFood() {
    const S = this.s;
    for (let i = 0; i < 200; i++) {
      const f: Vec = [2 + Math.floor(Math.random() * 18), 2 + Math.floor(Math.random() * 23)];
      if (!S.body.some((b) => Math.abs(b[0] - f[0]) < 2 && Math.abs(b[1] - f[1]) < 2)) {
        S.food = f;
        return;
      }
    }
  }

  /** Breadth-first towards the food; without a way, the longest open run. */
  private snakePath(): Vec | null {
    const S = this.s;
    const W = 22;
    const H = 27;
    const seen = new Set(S.body.slice(0, -1).map((b) => b[0] + b[1] * W));
    const head = S.body[0]!;
    const q: [number, number, Vec | null][] = [[head[0], head[1], null]];
    let any: Vec | null = null;
    const ahead: Vec[] = [S.dir, [S.dir[1], S.dir[0]], [-S.dir[1], -S.dir[0]]];
    const all: Vec[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let i = 0; i < q.length; i++) {
      const [x, y, first] = q[i]!;
      for (const d of i ? all : ahead) {
        const nx = x + d[0];
        const ny = y + d[1];
        const k = nx + ny * W;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(k)) continue;
        seen.add(k);
        const f = first ?? d;
        any = any ?? f;
        if (nx === S.food[0] && ny === S.food[1]) return f;
        q.push([nx, ny, f]);
      }
    }
    return q.length > 1 ? q[q.length - 1]![2] : any;
  }

  private steer(d: Vec) {
    const S = this.s;
    if (d[0] !== -S.dir[0] || d[1] !== -S.dir[1]) S.dir = d;
    S.manual = 240;
  }

  private snakeStep() {
    const S = this.s;
    const letters = this.words.join('').length;
    if (S.win) {
      if (--S.win === 0) {
        this.snakeInit();
        this.s.got = 0;
        this.snakeFood();
      }
      return;
    }
    if (S.manual > 0) S.manual--;
    if (++S.t % 7) return;
    if (!S.manual) S.dir = this.snakePath() ?? S.dir;
    const head = S.body[0]!;
    const h: Vec = [(head[0] + S.dir[0] + 22) % 22, (head[1] + S.dir[1] + 27) % 27];
    if (S.body.slice(0, -1).some((b) => b[0] === h[0] && b[1] === h[1])) {
      const got = S.got;
      this.snakeInit();
      this.s.got = got;
      this.snakeFood();
      return;
    }
    S.body.unshift(h);
    if (h[0] === S.food[0] && h[1] === S.food[1]) {
      S.got++;
      if (S.got >= letters) S.win = 170;
      else this.snakeFood();
    } else S.body.pop();
  }

  private snakeDraw() {
    const S = this.s;
    const bg = '#B1E0C9';
    const ink = '#123624';
    const dim = '#8AC9B0';
    this.px(0, 0, PIXEL_W, PIXEL_H, bg);
    let k = 0;
    const blink = S.win > 0 && Math.floor(S.win / 12) % 2 === 1;
    this.words.forEach((word, row) => {
      const s = fit(word);
      const x = Math.round((PIXEL_W - (word.length * 6 - 1) * s) / 2);
      const base = k;
      this.eachPixel(word, x, 11 + row * 25, s, (a, b, i) =>
        this.px(a, b, s, s, base + i < S.got && !blink ? ink : dim)
      );
      k += word.length;
    });
    const ox = 4;
    const oy = 66;
    this.px(2, 64, 92, 1, ink);
    this.px(2, 175, 92, 1, ink);
    this.px(2, 64, 1, 112, ink);
    this.px(93, 64, 1, 112, ink);
    S.body.forEach((b, i) => {
      this.px(ox + b[0] * 4, oy + b[1] * 4, 4, 4, ink);
      if (i) this.px(ox + b[0] * 4 + 1, oy + b[1] * 4 + 1, 1, 1, bg);
    });
    const hd = S.body[0]!;
    this.px(ox + hd[0] * 4 + 1, oy + hd[1] * 4 + 1, 2, 1, bg);
    if (!S.win) {
      const ch = this.words.join('')[S.got] ?? 'O';
      this.eachPixel(ch, ox + S.food[0] * 4 - 1, oy + S.food[1] * 4 - 2, 1, (a, b) =>
        this.px(a, b, 1, 1, ink)
      );
    }
    this.type('DEINE SEITE', 183, 1, ink);
  }

  // ---------- Lastenrad: rides through the land, jumps the cones ----------

  private flower(x: number, y: number) {
    const o = '#A35A00';
    const p = '#FFB800';
    this.px(x + 2, y, 3, 7, o);
    this.px(x, y + 2, 7, 3, o);
    this.px(x + 1, y + 1, 5, 5, o);
    this.px(x + 2, y + 1, 3, 5, p);
    this.px(x + 1, y + 2, 5, 3, p);
    this.px(x + 3, y, 1, 7, p);
    this.px(x, y + 3, 7, 1, p);
    this.px(x + 2, y + 3, 3, 1, '#4A3200');
    this.px(x + 3, y + 2, 1, 3, '#4A3200');
  }

  private bikeInit() {
    this.b = {
      t: 0,
      x: 0,
      y: 0,
      v: 0,
      pts: 0,
      hit: 0,
      obs: [70, 150],
      fl: [112, 124, 190],
      manual: 0,
    };
  }

  private bikeJump() {
    if (this.b.y === 0) this.b.v = 2.35;
  }

  private bikeStep() {
    const B = this.b;
    B.t++;
    B.x += 0.8;
    if (B.manual) B.manual--;
    if (B.hit) B.hit--;
    if (B.v || B.y) {
      B.y += B.v;
      B.v -= 0.095;
      if (B.y <= 0) {
        B.y = 0;
        B.v = 0;
      }
    }
    const move = (list: number[], gap: number) => {
      for (let i = 0; i < list.length; i++) {
        list[i]! -= 0.8;
        if (list[i]! < -14) list[i] = Math.max(PIXEL_W, ...list) + gap + Math.random() * 34;
      }
    };
    move(B.obs, 62);
    move(B.fl, 16);
    B.obs.forEach((o) => {
      if (!B.manual && o > 42 && o < 43.5) this.bikeJump();
      if (o > 12 && o < 38 && B.y < 7 && !B.hit) B.hit = 50;
    });
    B.fl.forEach((f, i) => {
      if (f > 20 && f < 38 && B.y > 5) {
        B.pts++;
        B.fl[i] = -20;
      }
    });
  }

  private bikeDraw() {
    const B = this.b;
    const ink = '#123624';
    const G = 158;
    this.px(0, 0, PIXEL_W, PIXEL_H, '#FFE98F');
    this.disc(72, 92, 17, '#FFE14D');
    this.disc(72, 92, 13, '#FFF3B8');
    for (const [x, y] of [
      [10, 80],
      [64, 72],
      [118, 84],
    ] as const) {
      const cx = ((((x - B.x * 0.12) % 130) + 130) % 130) - 14;
      this.px(cx, y, 14, 3, '#FFFFFF');
      this.px(cx + 3, y - 2, 7, 2, '#FFFFFF');
    }
    for (let x = 0; x < PIXEL_W; x++) {
      const wx = x + Math.floor(B.x * 0.2);
      const h = Math.round(15 + 8 * Math.sin(wx / 17) + 4 * Math.sin(wx / 7.3));
      this.px(x, G - 10 - h, 1, h + 12, '#B1E0C9');
    }
    [20, 78].forEach((x, i) => {
      const cx = ((((x - B.x * 0.3) % 120) + 120) % 120) - 12;
      const top = G - 46 + i * 8;
      this.px(cx, top, 2, G - top, '#FFFFFF');
      for (let k = 0; k < 3; k++) {
        const a = B.t * 0.035 + k * 2.094 + i;
        this.line(cx, top, cx + Math.cos(a) * 13, top + Math.sin(a) * 13, '#FFFFFF', 2);
      }
    });
    for (let x = 0; x < PIXEL_W; x++) {
      const wx = x + Math.floor(B.x * 0.5);
      const h = Math.round(8 + 4 * Math.sin(wx / 11) + 2 * Math.sin(wx / 4.1));
      this.px(x, G - h, 1, h + 2, '#6BAA91');
    }
    this.words.forEach((word, row) => {
      const s = fit(word);
      const x = Math.round((PIXEL_W - (word.length * 6 - 1) * s) / 2);
      const off = (i: number) => Math.round(Math.sin(B.t * 0.05 - (i + row * 2) * 0.7) * 2);
      this.eachPixel(word, x, 14 + row * 27, s, (a, b, i) =>
        this.px(a + 1, b + 1 + off(i), s, s, '#FFFFFF')
      );
      this.eachPixel(word, x, 14 + row * 27, s, (a, b, i) =>
        this.px(a, b + off(i), s, s, '#316049')
      );
    });
    this.px(0, G, PIXEL_W, 3, '#52907A');
    this.px(0, G + 3, PIXEL_W, 14, '#3A3A3A');
    this.px(0, G + 17, PIXEL_W, 27, '#285040');
    for (let i = 0; i < 7; i++)
      this.px(((((i * 18 - B.x) % 126) + 126) % 126) - 18, G + 9, 9, 1, '#F5F1E9');
    B.fl.forEach((f) => this.flower(f - 2, G - 28));
    const gy = G + 6;
    B.obs.forEach((o) => {
      this.px(o, gy - 1, 7, 2, '#B23A0A');
      this.px(o + 1, gy - 4, 5, 3, '#E8590C');
      this.px(o + 2, gy - 6, 3, 2, '#FFFFFF');
      this.px(o + 3, gy - 8, 1, 2, '#E8590C');
    });
    if (!(B.hit && Math.floor(B.hit / 5) % 2)) {
      const x = 14;
      const y = gy - Math.round(B.y);
      const a = B.x / 4;
      for (const [cx, cy] of [
        [x + 3, y - 4],
        [x + 25, y - 4],
      ] as const) {
        this.disc(cx, cy, 4, '#1E1E1E');
        this.disc(cx, cy, 2, '#DCDCDC');
        this.line(cx, cy, cx + Math.cos(a) * 2, cy + Math.sin(a) * 2, '#1E1E1E');
      }
      this.line(x + 3, y - 5, x + 7, y - 11, ink, 2);
      this.line(x + 4, y - 5, x + 11, y - 5, ink, 2);
      this.line(x + 10, y - 5, x + 14, y - 12, ink, 2);
      this.px(x + 14, y - 12, 13, 7, '#F5F1E9');
      this.px(x + 14, y - 12, 13, 1, ink);
      this.px(x + 14, y - 6, 13, 1, ink);
      this.px(x + 14, y - 12, 1, 7, ink);
      this.px(x + 26, y - 12, 1, 7, ink);
      this.px(x + 19, y - 19, 3, 5, '#FFB800');
      this.px(x + 18, y - 18, 5, 3, '#FFB800');
      this.px(x + 19, y - 18, 3, 3, '#6B4A00');
      this.px(x + 20, y - 14, 1, 2, '#316049');
      const p = Math.sin(a) * 2;
      const q = Math.cos(a) * 2;
      this.line(x + 7, y - 12, x + 9 + p, y - 5 + q, '#2E4A7D', 2);
      this.px(x + 5, y - 19, 5, 7, '#316049');
      this.line(x + 8, y - 17, x + 13, y - 14, '#316049', 2);
      this.px(x + 6, y - 24, 5, 5, '#E0A77E');
      this.px(x + 9, y - 22, 1, 1, ink);
      this.px(x + 5, y - 26, 6, 3, '#D32F2F');
      this.px(x + 4, y - 24, 2, 1, '#D32F2F');
    }
    this.type('DEINE SEITE', 179, 1, '#F5F1E9');
    this.flower(37, 189);
    this.type(String(B.pts % 100).padStart(2, '0'), 189, 1, '#FFE14D', 48);
  }

  // ---------- Blöcke: HELLO WORLD is the wall, knocked-out bricks grow back ----------

  private wallInit() {
    this.w = {
      key: '',
      bricks: [],
      bits: [],
      ball: { x: 48, y: 120, vx: 0.9, vy: -1.35 },
      pad: 48,
      aim: null,
      manual: 0,
      t: 0,
    };
    const cols = ['#FFE14D', '#8AC9B0'];
    this.words.forEach((word, row) => {
      const s = fit(word);
      const x = Math.round((PIXEL_W - (word.length * 6 - 1) * s) / 2);
      this.eachPixel(word, x, 22 + row * 28, s, (a, b) =>
        this.w.bricks.push({ x: a, y: b, s, c: cols[row]!, off: 0 })
      );
    });
  }

  private wallStep() {
    const W = this.w;
    const b = W.ball;
    W.t++;
    if (W.manual) W.manual--;
    const target = W.manual && W.aim !== null ? W.aim : b.x + Math.sin(W.t / 40) * 6;
    W.pad += Math.max(-2.2, Math.min(2.2, target - W.pad));
    W.pad = Math.max(13, Math.min(83, W.pad));
    W.bricks.forEach((k) => {
      if (k.off) k.off--;
    });
    W.bits = W.bits.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06;
      return p.y < PIXEL_H;
    });
    const hit = (x: number, y: number) =>
      W.bricks.filter(
        (k) => !k.off && x + 2 > k.x && x - 1 < k.x + k.s && y + 2 > k.y && y - 1 < k.y + k.s
      );
    const smash = (list: Brick[]) =>
      list.forEach((k) => {
        k.off = 420;
        W.bits.push({
          x: k.x,
          y: k.y,
          vx: Math.random() * 1.2 - 0.6,
          vy: -Math.random() * 0.8,
          c: k.c,
        });
      });
    b.x += b.vx;
    if (b.x < 4 || b.x > 91) {
      b.vx *= -1;
      b.x = Math.max(4, Math.min(91, b.x));
    }
    let h = hit(b.x, b.y);
    if (h.length) {
      smash(h);
      b.vx *= -1;
      b.x += b.vx;
    }
    b.y += b.vy;
    if (b.y < 5) {
      b.vy = Math.abs(b.vy);
      b.y = 5;
    }
    h = hit(b.x, b.y);
    if (h.length) {
      smash(h);
      b.vy *= -1;
      b.y += b.vy;
    }
    if (b.vy > 0 && b.y > 166 && b.y < 171 && Math.abs(b.x - W.pad) < 13) {
      b.vy = -1.35;
      b.vx = Math.max(-1.3, Math.min(1.3, (b.x - W.pad) / 8 + (Math.random() - 0.5) * 0.5));
      if (Math.abs(b.vx) < 0.25) b.vx = 0.5;
    }
    if (b.y > 210) {
      b.x = W.pad;
      b.y = 150;
      b.vy = -1.35;
      b.vx = 0.7;
    }
  }

  private wallDraw() {
    const W = this.w;
    const b = W.ball;
    this.px(0, 0, PIXEL_W, PIXEL_H, '#123624');
    for (let y = 8; y < 178; y += 10)
      for (let x = 8; x < 92; x += 10) this.px(x, y, 1, 1, '#285040');
    W.bricks.forEach((k) => {
      if (k.off > 40 || (k.off && Math.floor(k.off / 6) % 2)) return;
      this.px(k.x, k.y, k.s, k.s, k.c);
      if (k.s > 2) this.px(k.x, k.y + k.s - 1, k.s, 1, k.c === '#FFE14D' ? '#D9B400' : '#52907A');
    });
    W.bits.forEach((p) => this.px(p.x, p.y, 2, 2, p.c));
    this.px(W.pad - 11, 169, 23, 4, '#F5F1E9');
    this.px(W.pad - 11, 169, 4, 4, '#D32F2F');
    this.px(W.pad + 8, 169, 4, 4, '#D32F2F');
    this.px(b.x - 1, b.y - 1, 3, 3, '#FFFFFF');
    this.type('DEINE SEITE', 183, 1, '#B1E0C9');
  }
}

const LAST_GAME_KEY = 'gx-spiel';

/** A game for this visit: random, but never the one of the last visit. */
export function pickPixelGame(): PixelGameId {
  let last = '';
  try {
    last = localStorage.getItem(LAST_GAME_KEY) ?? '';
  } catch {
    // storage off: any game will do
  }
  const rest = PIXEL_GAMES.filter((g) => g !== last);
  const pick = rest[Math.floor(Math.random() * rest.length)] ?? 'snake';
  try {
    localStorage.setItem(LAST_GAME_KEY, pick);
  } catch {
    // see above
  }
  return pick;
}
