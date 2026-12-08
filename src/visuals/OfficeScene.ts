/**
 * Сцена офиса на PixiJS.
 *
 * Окружение — реальные фотографии (см. CREDITS.md): панорама заброшенного
 * помещения, коридор за дверями и металлическая роллета. Pixi отвечает за
 * панорамирование фона, сдвиг дверей, свет, спрайты аниматроников и тряску
 * при скримере. Никакой игровой логики здесь нет — только `getSnapshot()`.
 */

import { Application, Assets, Container, Graphics, MeshPlane, Rectangle, Sprite, Texture } from 'pixi.js';
import type { AnimatronicId, DoorSide, GameCoreApi, GameSnapshot } from '../types/game';
import { DOOR_IMAGE, HALL_IMAGE, OFFICE_IMAGE, assetUrl } from './assets';

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const lerp = (from: number, to: number, t: number): number => from + (to - from) * t;

function flicker(now: number, speed = 0.013): number {
  return 0.5 + 0.5 * Math.sin(now * speed) * Math.sin(now * speed * 2.17 + 1.3);
}

interface DoorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OfficeSceneHandle {
  render(snapshot: GameSnapshot, now: number, dtMs: number): void;
  dispose(): void;
  /** Диагностика для dev-консоли. */
  debug(): Record<string, unknown>;
  /** Средняя яркость областей сцены (проверка рендера без скриншотов). */
  probe(): Record<string, unknown>;
}

async function loadTexture(path: string): Promise<Texture | null> {
  try {
    return await Assets.load<Texture>(assetUrl(path));
  } catch {
    return null;
  }
}

/**
 * Кроп текстуры по принципу CSS object-fit: cover под размер проёма.
 * Без масок Pixi — маска в v8 на общих спрайтах вела себя нестабильно.
 */
function coverTexture(base: Texture, width: number, height: number): Texture {
  const scale = Math.max(width / base.width, height / base.height);
  const cropW = Math.min(base.width, Math.max(1, Math.round(width / scale)));
  const cropH = Math.min(base.height, Math.max(1, Math.round(height / scale)));
  const x = Math.round((base.width - cropW) / 2);
  const y = Math.round((base.height - cropH) / 2);
  return new Texture({ source: base.source, frame: new Rectangle(x, y, cropW, cropH) });
}

export function createOfficeScene(stage: HTMLElement, core: GameCoreApi): OfficeSceneHandle {
  const definitions = core.getAnimatronics();

  const app = new Application();
  const shake = new Container();
  const doors: Record<DoorSide, DoorRect> = {
    left: { x: 0, y: 0, w: 0, h: 0 },
    right: { x: 0, y: 0, w: 0, h: 0 },
  };

  let ready = false;
  let disposed = false;
  let screenW = 0;
  let screenH = 0;

  let backdrop: MeshPlane | null = null;
  let backdropBasePos: Float32Array | null = null;
  let backdropBaseUV: Float32Array | null = null;
  let fallback: Graphics | null = null;
  let shade: Graphics | null = null;
  const halls: Partial<Record<DoorSide, Sprite>> = {};
  const shutters: Partial<Record<DoorSide, Sprite>> = {};
  const beams: Record<DoorSide, Graphics> = { left: new Graphics(), right: new Graphics() };
  const frames: Record<DoorSide, Graphics> = { left: new Graphics(), right: new Graphics() };
  const lamps: Record<DoorSide, Graphics> = { left: new Graphics(), right: new Graphics() };
  const entities = new Container();
  const sprites = new Map<AnimatronicId, Sprite>();
  const hallBase: Partial<Record<DoorSide, Texture>> = {};
  const shutterBase: Partial<Record<DoorSide, Texture>> = {};

  /** Подгоняет спрайт под прямоугольник проёма с сохранением пропорций (cover). */
  function fitCover(sprite: Sprite, base: Texture, width: number, height: number): void {
    if (base.width <= 0 || base.height <= 0) return;
    const next = coverTexture(base, width, height);
    const previous = sprite.texture;
    sprite.texture = next;
    if (previous && previous !== base) previous.destroy(false);
    sprite.setSize(width, height);
  }

  const closedAmount: Record<DoorSide, number> = { left: 0, right: 0 };
  const lightAmount: Record<DoorSide, number> = { left: 0, right: 0 };

  let pan = 0;
  let targetPan = 0;
  let shakeUntil = 0;
  let flashAmount = 0;
  let lastPhase: GameSnapshot['phase'] = core.getSnapshot().phase;

  // DOM-эффекты поверх канваса: виньетка, блэкаут, глаза, вспышка.
  const fx = document.createElement('div');
  fx.className = 'visuals-office-fx';
  const vignette = document.createElement('div');
  vignette.className = 'visuals-vignette';
  const blackout = document.createElement('div');
  blackout.className = 'visuals-blackout';
  const eyes = document.createElement('div');
  eyes.className = 'visuals-eyes';
  const eyeLeft = document.createElement('span');
  const eyeRight = document.createElement('span');
  eyes.append(eyeLeft, eyeRight);
  const flash = document.createElement('div');
  flash.className = 'visuals-flash';
  fx.append(vignette, blackout, eyes, flash);

  function onPointerMove(event: PointerEvent): void {
    targetPan = clamp((event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
  }

  function layout(w: number, h: number): void {
    screenW = w;
    screenH = h;

    if (backdrop && backdrop.texture.width > 0) {
      const cover = Math.max(w / backdrop.texture.width, h / backdrop.texture.height) * 1.22;
      backdrop.scale.set(cover);
    }
    if (fallback) {
      fallback.clear().rect(0, 0, w, h).fill(0x040608);
    }
    if (shade) {
      shade.clear().rect(0, 0, w, h).fill({ color: 0x05080c, alpha: 0.26 });
    }

    // Проёмы держим в верхней части боковых стен: нижние углы экрана заняты
    // кнопками дверей/света и панелью питания HUD, перекрывать их нельзя.
    const doorW = clamp(w * 0.125, 118, 250);
    const doorH = clamp(h * 0.52, 300, 560);
    const doorY = Math.max(h * 0.09, 48);
    doors.left = { x: w * 0.012, y: doorY, w: doorW, h: doorH };
    doors.right = { x: w - doorW - w * 0.012, y: doorY, w: doorW, h: doorH };

    for (const side of ['left', 'right'] as const) {
      const rect = doors[side];

      // Коридор и полотно двери — кроп фото (cover), без масок и растяжения.
      const hall = halls[side];
      const hallSource = hallBase[side];
      if (hall && hallSource) {
        fitCover(hall, hallSource, rect.w, rect.h);
        hall.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2);
      }

      const shutter = shutters[side];
      const shutterSource = shutterBase[side];
      if (shutter && shutterSource) {
        fitCover(shutter, shutterSource, rect.w, rect.h);
        shutter.x = rect.x + rect.w / 2;
      }

      // Тёплый свет в проёме и мягкое пятно на полу у порога (без резких полигонов).
      const beam = beams[side];
      beam.clear();
      beam.rect(rect.x, rect.y, rect.w, rect.h).fill({ color: 0xffd9a8, alpha: 0.1 });
      const inner = side === 'left' ? rect.x + rect.w : rect.x;
      const glowX = side === 'left' ? inner + rect.w * 0.5 : inner - rect.w * 0.5;
      const glowY = rect.y + rect.h * 0.93;
      for (let ring = 12; ring >= 1; ring -= 1) {
        beam
          .ellipse(glowX, glowY, rect.w * (0.35 + ring * 0.14), rect.h * (0.03 + ring * 0.012))
          .fill({ color: 0xffcf92, alpha: 0.012 });
      }
      beam.alpha = 0;

      // Рама проёма — только полосы по периметру, проём остаётся прозрачным.
      const frame = frames[side];
      const edge = 8;
      frame.clear();
      frame.rect(rect.x - edge, rect.y - edge, rect.w + edge * 2, edge).fill(0x0e1318);
      frame.rect(rect.x - edge, rect.y + rect.h, rect.w + edge * 2, edge).fill(0x0e1318);
      frame.rect(rect.x - edge, rect.y, edge, rect.h).fill(0x0e1318);
      frame.rect(rect.x + rect.w, rect.y, edge, rect.h).fill(0x0e1318);
      frame.rect(rect.x, rect.y, rect.w, rect.h).stroke({ width: 2, color: 0x3a444d, alpha: 0.8 });
      frame.rect(rect.x + 5, rect.y + 5, rect.w - 10, rect.h - 10).stroke({
        width: 1,
        color: 0x59666f,
        alpha: 0.3,
      });

      // Индикатор двери рядом с проёмом.
      const lamp = lamps[side];
      const lx = side === 'left' ? rect.x + rect.w + 20 : rect.x - 20;
      const ly = rect.y + 26;
      lamp.clear();
      lamp.circle(lx, ly, 10).fill({ color: 0x05080a, alpha: 0.9 });
      lamp.circle(lx, ly, 10).stroke({ width: 2, color: 0x2b343b });
    }

    const entityHeight = doorH * 0.95;
    for (const sprite of sprites.values()) {
      const texture = sprite.texture;
      if (!texture || texture.height === 0) continue;
      let scale = entityHeight / texture.height;
      if (texture.width * scale > doorW * 2) scale = (doorW * 2) / texture.width;
      sprite.scale.set(scale);
    }
  }

  function resize(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    if (w === screenW && h === screenH) return;
    app.renderer.resize(w, h);
    layout(w, h);
  }

  async function boot(): Promise<void> {
    try {
      await app.init({
        width: Math.max(320, window.innerWidth),
        height: Math.max(240, window.innerHeight),
        background: '#030507',
        antialias: true,
        autoDensity: true,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        autoStart: false,
        preference: 'webgl',
      });
    } catch {
      return;
    }

    if (disposed) {
      app.destroy(true);
      return;
    }
    app.ticker.stop();

    const [officeTexture, hallTexture, doorTexture] = await Promise.all([
      loadTexture(OFFICE_IMAGE),
      loadTexture(HALL_IMAGE),
      loadTexture(DOOR_IMAGE),
    ]);
    if (disposed) return;

    app.stage.addChild(shake);

    if (officeTexture) {
      // Панорама — не плоский спрайт, а сетка: её вершины и UV каждый кадр
      // изгибаются, чтобы фон читался как изогнутая стена (псевдо-3D).
      backdrop = new MeshPlane({ texture: officeTexture, verticesX: 56, verticesY: 14 });
      backdrop.autoResize = false;
      backdrop.tint = 0xaab6c2;
      backdropBasePos = new Float32Array(backdrop.geometry.buffers[0].data as Float32Array);
      backdropBaseUV = new Float32Array(backdrop.geometry.buffers[1].data as Float32Array);
      shake.addChild(backdrop);
    } else {
      fallback = new Graphics();
      shake.addChild(fallback);
    }

    shade = new Graphics();
    shake.addChild(shade);

    for (const side of ['left', 'right'] as const) {
      if (hallTexture) {
        const hall = new Sprite(hallTexture);
        hall.anchor.set(0.5, 0.5);
        hall.tint = 0x232a30;
        halls[side] = hall;
        hallBase[side] = hallTexture;
        shake.addChild(hall);
      }
      // Свет и пятно от порога живут под спрайтами, чтобы не «резать» персонажей.
      shake.addChild(beams[side]);
    }

    shake.addChild(entities);

    // Спрайты аниматроников — реальные PNG из public/assets.
    await Promise.all(
      definitions.map(async (definition) => {
        try {
          const texture = await Assets.load<Texture>(assetUrl(definition.sprite));
          if (disposed || !texture) return;
          const sprite = new Sprite(texture);
          sprite.anchor.set(0.5, 1);
          sprite.visible = false;
          sprites.set(definition.id, sprite);
          entities.addChild(sprite);
        } catch {
          /* Нет спрайта — персонаж просто не отрисуется. */
        }
      }),
    );
    if (disposed) return;

    for (const side of ['left', 'right'] as const) {
      if (doorTexture) {
        const shutter = new Sprite(doorTexture);
        shutter.anchor.set(0.5, 0);
        shutter.tint = 0x8b949c;
        shutters[side] = shutter;
        shutterBase[side] = doorTexture;
        shake.addChild(shutter);
      }

      shake.addChild(frames[side], lamps[side]);
    }

    stage.appendChild(app.canvas);
    stage.appendChild(fx);
    window.addEventListener('pointermove', onPointerMove);

    ready = true;
    screenW = 0;
    screenH = 0;
    layout(Math.max(320, stage.clientWidth || window.innerWidth), Math.max(240, stage.clientHeight || window.innerHeight));
  }

  function updateDoors(snapshot: GameSnapshot, dtMs: number): void {
    const ease = Math.min(1, dtMs / 120);

    for (const side of ['left', 'right'] as const) {
      const targetClosed = snapshot.doors[side].closed ? 1 : 0;
      closedAmount[side] = lerp(closedAmount[side], targetClosed, ease);

      const shutter = shutters[side];
      if (shutter) {
        const rect = doors[side];
        shutter.y = rect.y - shutter.height * (1 - closedAmount[side]);
        shutter.visible = closedAmount[side] > 0.001;
      }

      const targetLight = snapshot.doors[side].lightOn && !snapshot.power.blackout ? 1 : 0;
      lightAmount[side] = lerp(lightAmount[side], targetLight, Math.min(1, dtMs / 100));
      const beam = beams[side];
      beam.alpha = lightAmount[side] * (snapshot.sabotage?.active ? 0.45 + flicker(performance.now(), 0.04) * 0.55 : 1);

      const hall = halls[side];
      if (hall) {
        hall.tint = lightAmount[side] > 0.5 ? 0xcfd9e0 : 0x232a30;
      }

      const lamp = lamps[side];
      const rect = doors[side];
      if (lamp) {
        const lx = side === 'left' ? rect.x + rect.w + 20 : rect.x - 20;
        const ly = rect.y + 26;
        lamp.clear();
        lamp.circle(lx, ly, 10).fill({ color: 0x05080a, alpha: 0.9 });
        lamp.circle(lx, ly, 10).stroke({ width: 2, color: 0x2b343b });
        const color = snapshot.power.blackout
          ? 0x1d2327
          : snapshot.doors[side].closed
            ? 0xff3b2f
            : 0x3bd76b;
        lamp.circle(lx, ly, 5).fill({ color, alpha: snapshot.power.blackout ? 0.45 : 0.95 });
      }
    }
  }

  function updateEntities(snapshot: GameSnapshot): void {
    for (const sprite of sprites.values()) sprite.visible = false;

    const perSide: Record<DoorSide, Array<{ id: AnimatronicId; activity: string }>> = { left: [], right: [] };
    for (const state of snapshot.animatronics) {
      if (state.door) perSide[state.door].push({ id: state.id, activity: state.activity });
    }

    for (const side of ['left', 'right'] as const) {
      const rect = doors[side];
      const lit = snapshot.doors[side].lightOn && !snapshot.power.blackout;
      const group = perSide[side];

      group.forEach((state, index) => {
        const sprite = sprites.get(state.id);
        if (!sprite) return;
        const attacking = state.activity === 'attacking';
        if (!lit && !attacking) return;

        const offset = group.length > 1 ? (index - (group.length - 1) / 2) * rect.w * 0.34 : 0;
        sprite.position.set(rect.x + rect.w / 2 + offset, rect.y + rect.h * 0.99);
        sprite.visible = true;

        if (attacking) {
          sprite.alpha = 0.96;
          sprite.tint = 0xffb3a3;
        } else {
          sprite.alpha = lit ? 1 : 0.5;
          sprite.tint = lit ? 0xffffff : 0x141a1f;
        }
      });
    }
  }

  function updateOverlays(snapshot: GameSnapshot, now: number, dtMs: number): void {
    const blackoutTarget = snapshot.power.blackout ? 0.86 + flicker(now, 0.02) * 0.1 : 0;
    blackout.style.opacity = String(lerp(Number(blackout.style.opacity) || 0, blackoutTarget, Math.min(1, dtMs / 140)));

    const eyesTarget = snapshot.power.blackout && snapshot.power.blackoutElapsedMs > 700 ? 0.45 + flicker(now, 0.055) * 0.55 : 0;
    eyes.style.opacity = String(lerp(Number(eyes.style.opacity) || 0, eyesTarget, Math.min(1, dtMs / 180)));

    flashAmount = Math.max(0, flashAmount - dtMs / 620);
    flash.style.opacity = String(flashAmount * 0.6);

    fx.classList.toggle('is-jammed', Boolean(snapshot.sabotage?.active));
    fx.classList.toggle('is-blackout', snapshot.power.blackout);
  }

  /**
   * Псевдо-3D панорама: гнём сетку фона, будто она наклеена на цилиндр.
   * Края экрана уходят вглубь и сжимаются по вертикали, а при повороте
   * головы (pan) дальняя сторона сжимается чуть сильнее — как в FNAF.
   */
  function distortBackdrop(): void {
    if (!backdrop || !backdropBasePos || !backdropBaseUV) return;
    const pos = backdrop.geometry.buffers[0];
    const uv = backdrop.geometry.buffers[1];
    const posData = pos.data as Float32Array;
    const uvData = uv.data as Float32Array;
    const basePos = backdropBasePos;
    const baseUV = backdropBaseUV;
    const centerY = backdrop.texture.height / 2;
    const halfScreen = Math.max(1, screenW / 2);

    for (let i = 0; i < basePos.length / 2; i += 1) {
      const lx = basePos[i * 2];
      const ly = basePos[i * 2 + 1];
      const screenX = backdrop.x + lx * backdrop.scale.x;
      const nx = clamp((screenX - halfScreen) / halfScreen, -1.25, 1.25);

      const depth = 1 - 0.06 * nx * nx;
      const turn = 1 + pan * 0.04 * nx;
      posData[i * 2 + 1] = centerY + (ly - centerY) * depth * turn;

      // Широкоугольный объектив: по краям экрана текстура поджимается к центру.
      const u = baseUV[i * 2];
      uvData[i * 2] = clamp(u + (0.5 - u) * 0.08 * nx * nx, 0, 1);
    }

    pos.update();
    uv.update();
  }

  function render(snapshot: GameSnapshot, now: number, dtMs: number): void {
    if (!ready || disposed) return;
    if (stage.clientWidth <= 0 || stage.clientHeight <= 0) return;

    resize(stage.clientWidth, stage.clientHeight);

    if (snapshot.phase === 'jumpscare' && lastPhase !== 'jumpscare') {
      shakeUntil = now + 800;
      flashAmount = 1;
    }
    lastPhase = snapshot.phase;

    pan = lerp(pan, targetPan + Math.sin(now * 0.00018) * 0.06, Math.min(1, dtMs / 200));

    if (backdrop) {
      const backdropW = backdrop.texture.width * backdrop.scale.x;
      const backdropH = backdrop.texture.height * backdrop.scale.y;
      const range = Math.max(0, (backdropW - screenW) / 2);
      backdrop.x = (screenW - backdropW) / 2 - pan * range;
      backdrop.y = (screenH - backdropH) / 2 - 8;
      distortBackdrop();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (now < shakeUntil) {
      const power = (shakeUntil - now) / 800;
      shakeX = (Math.random() * 2 - 1) * 22 * power;
      shakeY = (Math.random() * 2 - 1) * 14 * power;
    }
    shake.position.set(shakeX, shakeY);

    updateDoors(snapshot, dtMs);
    updateEntities(snapshot);
    updateOverlays(snapshot, now, dtMs);

    app.renderer.render(app.stage);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('pointermove', onPointerMove);
    fx.remove();
    if (ready) app.destroy(true, { children: true, texture: false, textureSource: false });
    ready = false;
    sprites.clear();
  }

  void boot();

  return {
    render,
    dispose,
    debug() {
      return {
        ready,
        screenW,
        screenH,
        stageChildren: shake.children.length,
        backdrop: backdrop
          ? {
              w: backdrop.texture.width,
              h: backdrop.texture.height,
              x: backdrop.x,
              y: backdrop.y,
              scale: backdrop.scale.x,
              width: backdrop.texture.width * backdrop.scale.x,
              height: backdrop.texture.height * backdrop.scale.y,
              mesh: true,
            }
          : null,
        halls: Object.keys(halls),
        shutters: Object.fromEntries(
          Object.entries(shutters).map(([side, sprite]) => [side, sprite ? { y: sprite.y, visible: sprite.visible, w: sprite.width, h: sprite.height } : null]),
        ),
        spriteCount: sprites.size,
        closedAmount,
        lightAmount,
        doors,
      };
    },
    probe() {
      try {
        app.renderer.render(app.stage);
        const { pixels, width, height } = app.renderer.extract.pixels({
          target: app.stage,
          frame: new Rectangle(0, 0, screenW, screenH),
        });
        const region = (x0: number, y0: number, x1: number, y1: number) => {
          let sum = 0;
          let sumSq = 0;
          let count = 0;
          for (let y = Math.floor(y0 * height); y < Math.floor(y1 * height); y += 4) {
            for (let x = Math.floor(x0 * width); x < Math.floor(x1 * width); x += 4) {
              const index = (y * width + x) * 4;
              const lum = 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
              sum += lum;
              sumSq += lum * lum;
              count += 1;
            }
          }
          const mean = count ? sum / count : 0;
          return { mean: Number(mean.toFixed(1)), sd: Number(Math.sqrt(Math.max(0, sumSq / count - mean * mean)).toFixed(1)) };
        };
        return {
          width,
          height,
          center: region(0.35, 0.3, 0.65, 0.7),
          left: region(0.02, 0.25, 0.16, 0.75),
          right: region(0.84, 0.25, 0.98, 0.75),
        };
      } catch (error) {
        return { error: String(error) };
      }
    },
  };
}
