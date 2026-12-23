import type { QuayCityDrawing, QuayShape } from './geometry';

/*
 * The Dashboard's canal (« ok maquette », Charles 23/12): houses across the water, the period's running total as a neon
 * tube above them, and the water that gives the whole picture back, line by line. The water moves when the light comes
 * on or a hand comes near, then calms down; still under reduced motion. The houses are empty: no one stands in a window
 * (docs/design/nuit-pro.md).
 */

export interface CityPicture {
  readonly width: number;
  readonly shape: QuayShape;
  readonly drawing: QuayCityDrawing;
  /** Lyah's window, lit while she works; null for whoever does not follow her. */
  readonly lyah: boolean | null;
}

type Ink = CanvasRenderingContext2D;

const NIGHT = {
  sky: ['#080509', '#1a0612', '#4a0a28'],
  goal: 'rgba(255,120,150,.6)',
  goalRing: '#ff8fa0',
  before: 'rgba(255,235,240,.6)',
  tube: '#ff3d66',
  core: '#fff3f5',
  lamp: '#fff',
  lampGlow: 'rgba(255,120,150,.68)',
  passed: '#1a0612',
  passedRing: '#fff',
  mark: ['rgba(255,190,205,.95)', 'rgba(255,60,110,.35)'],
  water: '#0b0308',
  shore: 'rgba(255,150,170,.5)',
  out: '#5a434b',
} as const;
const DAY = {
  sky: ['#fff6f6', '#ffe2de', '#ffc1bd'],
  goal: 'rgba(190,20,60,.55)',
  goalRing: '#b0002a',
  before: 'rgba(70,20,40,.6)',
  tube: '#d9123f',
  core: null,
  lamp: '#d9123f',
  lampGlow: 'rgba(255,60,100,.32)',
  passed: '#fff',
  passedRing: '#b0002a',
  mark: ['rgba(190,10,50,.8)', 'rgba(190,10,50,.25)'],
  water: '#fbd5d8',
  shore: 'rgba(120,20,50,.25)',
  out: '#c9a9b3',
} as const;

/** The light takes this long to run along the tube, the water this long to calm down. */
const LIGHT_MS = 1900;
const STIR_MS = 1500;
const CALM_S = 2.6;
/** Thirty pictures a second are enough for water. */
const FRAME_MS = 31;

/** Always the same houses for a width: a quay that changes at each read would distract. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const channel = (from: number, spread: number): string => String(Math.trunc(from + spread));

interface House {
  readonly x: number;
  readonly width: number;
  /** From the shore to its cornice. */
  readonly height: number;
  /** Which gable and which shade, 0 to 1. */
  readonly kind: number;
  readonly columns: number;
  /** One chance a pane, row after row from the top: what lights it. */
  readonly panes: readonly number[];
  /** It has a window lit in red on the quay. */
  readonly lit: boolean;
}

const PANES_FROM = 9;
const PANES_TO = 20;
const PANE_ROW = 13;

function housesOf(width: number): House[] {
  const next = seeded(77);
  const houses: House[] = [];
  let x = -8;
  while (x < width) {
    const wide = 26 + next() * 22;
    const height = 34 + next() * 46;
    const kind = next();
    const columns = wide > 36 ? 3 : 2;
    const rows = Math.max(0, Math.ceil((height - PANES_FROM - PANES_TO) / PANE_ROW));
    const panes = Array.from({ length: rows * columns }, next);
    const lit = next() > 0.42;
    if (lit) next();
    houses.push({ x, width: wide, height, kind, columns, panes, lit });
    x += wide + (next() > 0.85 ? 10 : 1);
  }
  return houses;
}

const LYAH_WINDOW = 25;
/** A house wide enough to hold her window between its walls. */
const LYAH_HOUSE = 34;

/** The house that holds Lyah's window: the nearest to her place on the quay, whole in the picture. */
function lyahHouse(width: number): House | undefined {
  const place = width * 0.88;
  const away = (house: House): number => Math.abs(house.x + house.width / 2 - place);
  return housesOf(width)
    .filter((house) => house.width >= LYAH_HOUSE && house.x + house.width <= width)
    .reduce<House | undefined>(
      (best, house) => (best === undefined || away(house) < away(best) ? house : best),
      undefined,
    );
}

/** The left edge of Lyah's window, in the middle of its house. */
export function lyahWindowAt(width: number): number {
  const house = lyahHouse(width);
  return house === undefined
    ? Math.round(width * 0.865)
    : Math.round(house.x + (house.width - LYAH_WINDOW) / 2);
}

function trace(ink: Ink, points: QuayCityDrawing['now']): void {
  ink.beginPath();
  points.forEach((point, i) => {
    const from = points[i - 1];
    if (from === undefined) {
      ink.moveTo(point.x, point.y);
      return;
    }
    const middle = (from.x + point.x) / 2;
    ink.bezierCurveTo(middle, from.y, middle, point.y, point.x, point.y);
  });
}

/** `hers` is the house of Lyah's window, which takes the place of its red one. */
function drawHouses(ink: Ink, width: number, shore: number, night: boolean, hers: number | null): void {
  for (const { x, width: w, height, kind, columns, panes, lit } of housesOf(width)) {
    const y = shore - height;
    ink.fillStyle = night
      ? `rgba(${channel(14, kind * 8)},4,${channel(11, kind * 6)},.94)`
      : `rgba(${channel(214, -kind * 16)},${channel(142, -kind * 16)},${channel(152, -kind * 12)},.5)`;
    ink.beginPath();
    ink.moveTo(x, shore);
    ink.lineTo(x, y);
    if (kind < 0.33) {
      // A stepped gable.
      ink.lineTo(x + w * 0.2, y);
      ink.lineTo(x + w * 0.2, y - 6);
      ink.lineTo(x + w * 0.36, y - 6);
      ink.lineTo(x + w * 0.36, y - 12);
      ink.lineTo(x + w * 0.64, y - 12);
      ink.lineTo(x + w * 0.64, y - 6);
      ink.lineTo(x + w * 0.8, y - 6);
      ink.lineTo(x + w * 0.8, y);
    } else if (kind < 0.7) {
      // A bell gable.
      ink.quadraticCurveTo(x + w * 0.3, y - 2, x + w * 0.36, y - 13);
      ink.lineTo(x + w * 0.64, y - 13);
      ink.quadraticCurveTo(x + w * 0.7, y - 2, x + w, y);
    } else ink.lineTo(x + w / 2, y - 14);
    ink.lineTo(x + w, y);
    ink.lineTo(x + w, shore);
    ink.fill();

    const pane = w / (columns * 2 + 1);
    panes.forEach((chance, i) => {
      ink.fillStyle = paneColour(chance, night);
      const row = Math.floor(i / columns);
      ink.fillRect(x + pane * (1 + (i % columns) * 2), y + PANES_FROM + row * PANE_ROW, pane, 7);
    });
    if (lit && x !== hers) {
      const left = x + w * 0.24;
      const wide = w * 0.52;
      if (night) {
        const glow = ink.createRadialGradient(x + w / 2, shore - 9, 2, x + w / 2, shore - 9, 34);
        glow.addColorStop(0, 'rgba(255,38,84,.55)');
        glow.addColorStop(1, 'rgba(255,38,84,0)');
        ink.fillStyle = glow;
        ink.fillRect(x - 22, shore - 44, w + 44, 44);
      }
      ink.fillStyle = night ? 'rgba(255,38,84,.95)' : 'rgba(255,38,84,.45)';
      ink.fillRect(left, shore - 15, wide, 13);
      ink.fillStyle = night ? 'rgba(20,4,12,.8)' : 'rgba(255,255,255,.6)';
      ink.fillRect(left + wide / 2 - 0.7, shore - 15, 1.4, 13);
    }
  }
}

function paneColour(chance: number, night: boolean): string {
  if (!night) return chance > 0.8 ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.22)';
  if (chance > 0.86) return 'rgba(255,176,120,.75)';
  return chance > 0.76 ? 'rgba(255,70,110,.8)' : 'rgba(255,190,205,.05)';
}

/** All that stands above the water but what moves; `reach` is how far the light has run along the tube, 0 to 1. */
function drawSky(
  ink: Ink,
  { width, shape, drawing, lyah }: CityPicture,
  night: boolean,
  reach: number,
): void {
  const { shore } = shape;
  const colour = night ? NIGHT : DAY;
  ink.clearRect(0, 0, width, shore);
  const air = ink.createLinearGradient(0, 0, 0, shore);
  colour.sky.forEach((stop, i) => {
    air.addColorStop(i / (colour.sky.length - 1), stop);
  });
  ink.fillStyle = air;
  ink.fillRect(0, 0, width, shore);
  drawHouses(ink, width, shore, night, lyah === null ? null : (lyahHouse(width)?.x ?? null));

  ink.lineCap = 'round';
  ink.lineJoin = 'round';
  ink.lineWidth = 1.5;
  if (drawing.before.length > 0) {
    ink.setLineDash([1, 6]);
    ink.strokeStyle = colour.before;
    trace(ink, drawing.before);
    ink.stroke();
  }
  const last = drawing.now.at(-1);
  if (drawing.goal !== null && last !== undefined) {
    ink.setLineDash([5, 7]);
    ink.strokeStyle = colour.goal;
    ink.beginPath();
    ink.moveTo(last.x, last.y);
    ink.lineTo(drawing.goal.x - 6, drawing.goal.y);
    ink.stroke();
    ink.setLineDash([]);
    ink.beginPath();
    ink.arc(drawing.goal.x, drawing.goal.y, 5, 0, 7);
    ink.lineWidth = 2;
    ink.strokeStyle = colour.goalRing;
    ink.stroke();
  }
  ink.setLineDash([]);

  if (!drawing.lit) {
    // Nothing sold: the tube is there, grey and out.
    ink.strokeStyle = colour.out;
    ink.lineWidth = 4;
    trace(ink, drawing.now);
    ink.stroke();
    return;
  }
  ink.save();
  ink.beginPath();
  // The light runs along the tube, then its halo is whole past now.
  ink.rect(0, 0, reach < 1 ? (last?.x ?? 0) * reach : width, shore);
  ink.clip();
  const layers = night ? 16 : 8;
  if (night) ink.globalCompositeOperation = 'lighter';
  for (let i = 0; i < layers; i += 1) {
    ink.lineWidth = night ? 110 * (1 - i / layers) ** 1.6 + 7 : 44 * (1 - i / layers) + 6;
    ink.strokeStyle = night ? `rgba(255,16,66,${String(0.017 + 0.0062 * i)})` : 'rgba(255,40,90,.035)';
    trace(ink, drawing.now);
    ink.stroke();
  }
  ink.globalCompositeOperation = 'source-over';
  ink.strokeStyle = colour.tube;
  ink.lineWidth = night ? 7 : 5.5;
  trace(ink, drawing.now);
  ink.stroke();
  if (colour.core !== null) {
    ink.strokeStyle = colour.core;
    ink.lineWidth = 3;
    trace(ink, drawing.now);
    ink.stroke();
  }
  ink.restore();
}

function drawLamp(ink: Ink, x: number, y: number, night: boolean, radius: number): void {
  const colour = night ? NIGHT : DAY;
  const glow = ink.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, colour.lampGlow);
  glow.addColorStop(1, 'rgba(255,30,80,0)');
  ink.fillStyle = glow;
  ink.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ink.fillStyle = colour.lamp;
  ink.beginPath();
  ink.arc(x, y, 6.5, 0, 7);
  ink.fill();
  if (night) return;
  ink.lineWidth = 2.5;
  ink.strokeStyle = '#fff';
  ink.stroke();
}

function drawLyahWindow(ink: Ink, width: number, shore: number, night: boolean, on: boolean): void {
  const x = lyahWindowAt(width);
  const y = shore - 19;
  if (on) {
    const glow = ink.createRadialGradient(x + 12, y + 8, 2, x + 12, y + 8, 70);
    glow.addColorStop(0, night ? 'rgba(165,110,255,.85)' : 'rgba(120,70,230,.4)');
    glow.addColorStop(1, 'rgba(150,90,255,0)');
    ink.fillStyle = glow;
    ink.fillRect(x - 58, y - 62, 140, shore - y + 62);
  }
  if (on) ink.fillStyle = night ? '#c9a8ff' : '#6a45d6';
  else ink.fillStyle = night ? '#1d1422' : '#b98f9f';
  ink.fillRect(x, y, LYAH_WINDOW, 17);
  const edge = on ? 1 : 0.5;
  ink.strokeStyle = night ? `rgba(185,162,255,${String(edge)})` : `rgba(91,52,201,${String(edge)})`;
  ink.lineWidth = 1;
  ink.strokeRect(x - 0.5, y - 0.5, 26, 18);
  ink.fillStyle = night ? 'rgba(20,8,30,.8)' : '#fff';
  ink.fillRect(x + 12, y, 1.2, 17);
}

/** The water: the picture above it, given back a line at a time, each shifted by the ripple of `time`. */
function drawWater(
  ink: Ink,
  above: HTMLCanvasElement,
  { width, shape }: CityPicture,
  scale: number,
  night: boolean,
  time: number,
): void {
  const { shore, scene } = shape;
  const deep = scene - shore;
  ink.fillStyle = night ? NIGHT.water : DAY.water;
  ink.fillRect(0, shore, width, deep);
  const line = 2.4;
  for (let y = 0; y < deep; y += line) {
    const down = y / deep;
    const from = shore - 2 - y * 1.32;
    if (from < 2) break;
    const swell = 1.5 + down * 15;
    const shift =
      Math.sin(y * 0.42 + time * 1.5) * swell * 0.55 +
      Math.sin(y * 0.17 - time * 1.05) * swell * 0.6 +
      Math.sin(y * 1.13 + time * 2.1) * swell * 0.28;
    ink.globalAlpha =
      (night ? 0.98 : 0.8) * (1 - down * 0.62) * (0.8 + 0.2 * Math.sin(y * 0.55 - time * 1.3));
    ink.drawImage(
      above,
      0,
      from * scale,
      width * scale,
      line * 1.6 * scale,
      shift - 16,
      shore + y,
      width + 32,
      line + 0.5,
    );
  }
  if (night) {
    ink.globalCompositeOperation = 'lighter';
    for (let y = 0; y < deep; y += 5) {
      const down = y / deep;
      const from = shore - 2 - y * 1.32;
      if (from < 2) break;
      ink.globalAlpha = 0.55 * (1 - down * 0.4) * (0.6 + 0.4 * Math.sin(y * 0.31 + time * 1.1));
      ink.drawImage(
        above,
        0,
        from * scale,
        width * scale,
        9 * scale,
        Math.sin(y * 0.21 + time) * (3 + down * 20) - 16,
        shore + y,
        width + 32,
        5.3,
      );
    }
    ink.globalCompositeOperation = 'multiply';
    ink.globalAlpha = 1;
    ink.fillStyle = '#ff9db4';
    ink.fillRect(0, shore, width, deep);
  }
  ink.globalAlpha = 1;
  ink.globalCompositeOperation = night ? 'lighter' : 'source-over';
  const next = seeded(5);
  for (let i = 0; i < 46; i += 1) {
    const x = next() * width;
    const y = next() ** 1.4 * deep;
    const length = 14 + next() * 70 * (0.4 + y / deep);
    const phase = next() * 6.3;
    const shine = 0.34 * Math.max(0, Math.sin(time * (0.5 + next() * 0.6) + phase)) * (1 - (y / deep) * 0.5);
    ink.fillStyle = night
      ? `rgba(255,96,130,${shine.toFixed(3)})`
      : `rgba(255,255,255,${(shine * 2).toFixed(3)})`;
    ink.fillRect(x - length / 2 + Math.sin(time * 0.4 + phase) * 8, shore + 4 + y, length, 1.3);
  }
  ink.globalCompositeOperation = 'source-over';
  ink.fillStyle = night ? NIGHT.shore : DAY.shore;
  ink.fillRect(0, shore - 0.5, width, 1);
}

export interface City {
  /** Another picture: a size, figures, Lyah's window. */
  readonly draw: (picture: CityPicture) => void;
  /** The step read, or none. */
  readonly read: (index: number | null) => void;
  /** The theme changed: every colour is painted again. */
  readonly repaint: () => void;
  readonly stop: () => void;
}

/** The scene alive on its canvas; null where nothing can be drawn (a browser without canvas, a test). */
export function lightCity(canvas: HTMLCanvasElement): City | null {
  const ink = canvas.getContext('2d');
  // What stands still, painted once; then with what moves above the water, for the water to give back.
  const still = document.createElement('canvas');
  const above = document.createElement('canvas');
  const stillInk = still.getContext('2d');
  const aboveInk = above.getContext('2d');
  if (ink === null || stillInk === null || aboveInk === null) return null;
  const calmly = window.matchMedia('(prefers-reduced-motion: reduce)');

  let picture: CityPicture | null = null;
  let scale = 1;
  let started: number | null = null;
  let painted = -1;
  let stir = 1;
  let calmFrom = 0;
  let flow = 0;
  let before = 0;
  let shown = 0;
  let request = 0;
  let visible = true;
  let at: number | null = null;
  let kept = 0;
  let glow = 0;

  const paint = (now: number, city: CityPicture): void => {
    const night = document.documentElement.dataset['theme'] !== 'light';
    const { width, shape, drawing } = city;
    started ??= now;
    const run = calmly.matches ? 1 : Math.min(1, Math.max(0, (now - started) / LIGHT_MS));
    const reach = 1 - (1 - run) ** 3;
    if (reach !== painted) {
      stillInk.setTransform(scale, 0, 0, scale, 0, 0);
      drawSky(stillInk, city, night, reach);
      painted = reach;
    }
    const since = Math.min(0.05, Math.max(0, now - before) / 1000);
    before = now;
    if (run === 1 && now > calmFrom) stir = Math.max(0, stir - since / CALM_S);
    flow += since * stir * stir * (3 - 2 * stir);

    aboveInk.setTransform(1, 0, 0, 1, 0, 0);
    aboveInk.drawImage(still, 0, 0);
    aboveInk.setTransform(scale, 0, 0, scale, 0, 0);
    if (city.lyah !== null) drawLyahWindow(aboveInk, width, shape.shore, night, city.lyah);
    const radius = width < 620 ? 32 : 52;
    if (drawing.lit) {
      // The lamp rides the light as it comes on, and stays at now.
      const along = reach * (drawing.now.length - 1);
      const from = drawing.now[Math.floor(along)];
      const to = drawing.now[Math.min(drawing.now.length - 1, Math.floor(along) + 1)];
      if (from !== undefined && to !== undefined) {
        const part = along - Math.floor(along);
        const eased = part * part * (3 - 2 * part);
        drawLamp(aboveInk, from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * eased, night, radius);
      }
    }
    if (drawing.passed !== null && run === 1) {
      const colour = night ? NIGHT : DAY;
      aboveInk.beginPath();
      aboveInk.arc(drawing.passed.x, drawing.passed.y, 6, 0, 7);
      aboveInk.fillStyle = colour.passed;
      aboveInk.fill();
      aboveInk.lineWidth = 2.5;
      aboveInk.strokeStyle = colour.passedRing;
      aboveInk.stroke();
    }
    glow = calmly.matches ? Number(at !== null) : glow + (Number(at !== null) - glow) * 0.2;
    if (at !== null) kept = at;
    const read = drawing.points[kept];
    if (glow > 0.02 && read !== undefined) {
      const [top, low] = night ? NIGHT.mark : DAY.mark;
      const beam = aboveInk.createLinearGradient(0, read.y, 0, shape.shore);
      beam.addColorStop(0, top);
      beam.addColorStop(1, low);
      aboveInk.globalAlpha = glow;
      aboveInk.fillStyle = beam;
      aboveInk.fillRect(read.x - 1, read.y, 2, shape.shore - read.y);
      drawLamp(aboveInk, read.x, read.y, night, radius);
      aboveInk.globalAlpha = 1;
    }

    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.drawImage(above, 0, 0);
    ink.setTransform(scale, 0, 0, scale, 0, 0);
    drawWater(ink, above, city, scale, night, flow);
  };

  const loop = (now: number): void => {
    request = 0;
    if (picture === null || !visible) return;
    if (now - shown >= FRAME_MS || calmly.matches) {
      shown = now;
      paint(now, picture);
    }
    const moving = painted < 1 || stir > 0 || Math.abs(Number(at !== null) - glow) > 0.02;
    if (moving && !calmly.matches) request = requestAnimationFrame(loop);
  };
  const kick = (): void => {
    if (request === 0) request = requestAnimationFrame(loop);
  };
  const wake = (): void => {
    stir = 1;
    calmFrom = performance.now() + STIR_MS;
    kick();
  };
  const sight =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          visible = entries.at(-1)?.isIntersecting ?? true;
          if (visible) wake();
        });
  sight?.observe(canvas);
  calmly.addEventListener('change', kick);

  return {
    draw: (next) => {
      picture = next;
      scale = Math.min(2, window.devicePixelRatio || 1);
      for (const one of [canvas, still, above]) {
        const wide = Math.round(next.width * scale);
        const high = Math.round(next.shape.scene * scale);
        if (one.width !== wide) one.width = wide;
        if (one.height !== high) one.height = high;
      }
      painted = -1;
      wake();
    },
    read: (index) => {
      at = index;
      if (index === null) kick();
      else wake();
    },
    repaint: () => {
      painted = -1;
      kick();
    },
    stop: () => {
      cancelAnimationFrame(request);
      sight?.disconnect();
      calmly.removeEventListener('change', kick);
    },
  };
}
