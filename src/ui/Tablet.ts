import { clamp, el, toggleClass } from './dom';
import type { CameraInfo, TabletDoorState, TabletHandlers, TabletProps } from './types';

export interface TabletView {
  readonly root: HTMLElement;
  /** Host element for the camera feed rendering (owned by VISUALS / App). */
  readonly feedHost: HTMLElement;
  update(props: TabletProps): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Координаты комнат из контракта (сетка 18..82 / 14..86) растягиваем в поле карты. */
const GRAPH_BOX = { x0: 18, x1: 82, y0: 14, y1: 86, padX: 13, spanX: 74, padY: 8, spanY: 68 };

/** Кабинет — не камера, но его позиция нужна на карте, чтобы видеть дистанцию. */
const OFFICE_ID = 'OFFICE';
const OFFICE_POINT = { x: 50, y: 92 };
/** К каким камерам кабинет подключён дверями (из описаний контракта). */
const OFFICE_DOORS: ReadonlyArray<{ door: 'left' | 'right'; camera: string; label: string }> = [
  { door: 'left', camera: 'CAM4', label: 'Левая дверь' },
  { door: 'right', camera: 'CAM10', label: 'Правая дверь' },
];

function readableCamera(camera: CameraInfo): string {
  return `${camera.code} — ${camera.name}`;
}

function shortCode(camera: CameraInfo): string {
  return camera.code.replace(/^cam\s*/i, '') || camera.code;
}

function project(camera: CameraInfo): { x: number; y: number } {
  const mapX = camera.mapX ?? 50;
  const mapY = camera.mapY ?? 50;
  const x = GRAPH_BOX.padX + ((mapX - GRAPH_BOX.x0) / (GRAPH_BOX.x1 - GRAPH_BOX.x0)) * GRAPH_BOX.spanX;
  const y = GRAPH_BOX.padY + ((mapY - GRAPH_BOX.y0) / (GRAPH_BOX.y1 - GRAPH_BOX.y0)) * GRAPH_BOX.spanY;
  return { x: clamp(x, 4, 96), y: clamp(y, 6, 92) };
}

interface EdgeView {
  path: SVGPathElement;
  from: string;
  to: string;
  kind: 'room' | 'door';
}

/** Размер узла в px — синхронизирован со стилями `.cam-node`. */
const NODE_SIZE = { w: 52, h: 30 };

/**
 * Строит дугу между комнатами так, чтобы она по возможности не проходила
 * сквозь чужие узлы (иначе прямой CAM1→CAM9 читается как связь с CAM5).
 */
function edgePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  placed: Map<string, { x: number; y: number }>,
  skip: readonly string[],
  unitX: number,
  unitY: number,
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  // Нормаль считаем в пиксельном пространстве, затем нормализуем в координатах viewBox.
  const px = dx / unitX;
  const py = dy / unitY;
  const pLen = Math.hypot(px, py) || 1;
  let nx = (-py / pLen) * unitX;
  let ny = (px / pLen) * unitY;
  const nm = Math.hypot(nx, ny) || 1;
  nx /= nm;
  ny /= nm;

  const baseX = (from.x + to.x) / 2;
  const baseY = (from.y + to.y) / 2;
  const halfW = (NODE_SIZE.w * unitX) / 2 + 1.5;
  const halfH = (NODE_SIZE.h * unitY) / 2 + 1.5;

  const collisions = (cx: number, cy: number): number => {
    let hits = 0;
    for (let t = 0.1; t <= 0.9; t += 0.05) {
      const mt = 1 - t;
      const qx = mt * mt * from.x + 2 * mt * t * cx + t * t * to.x;
      const qy = mt * mt * from.y + 2 * mt * t * cy + t * t * to.y;
      for (const [id, point] of placed) {
        if (skip.includes(id)) continue;
        if (Math.abs(qx - point.x) < halfW && Math.abs(qy - point.y) < halfH) {
          hits += 1;
          break;
        }
      }
    }
    return hits;
  };

  let best = { hits: Number.POSITIVE_INFINITY, cx: baseX, cy: baseY };
  // Смещение задаём в абсолютных единицах карты: дуга должна реально обойти
  // прямоугольник узла, а не «чуть-чуть» отклониться на длинной линии.
  const clearance = Math.abs(nx) * halfW + Math.abs(ny) * halfH + 2;
  for (const offset of [0, clearance * 2, -clearance * 2, clearance * 3, -clearance * 3]) {
    const cx = clamp(baseX + nx * offset, 2, 98);
    const cy = clamp(baseY + ny * offset, 2, 98);
    const hits = collisions(cx, cy);
    if (hits < best.hits) best = { hits, cx, cy };
    if (hits === 0) break;
  }

  if (best.hits === Number.POSITIVE_INFINITY) best = { hits: 0, cx: baseX, cy: baseY };
  if (Math.abs(best.cx - baseX) < 0.01 && Math.abs(best.cy - baseY) < 0.01) {
    return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} L ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
  }
  return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} Q ${best.cx.toFixed(2)} ${best.cy.toFixed(2)} ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
}

interface DoorView {
  chip: HTMLElement;
  state: HTMLElement;
  lamp: HTMLElement;
}

function createDoorChip(key: string, label: string): DoorView {
  const state = el('span', { class: 'cam-door__state', text: 'открыта' });
  const lamp = el('span', { class: 'cam-door__lamp' });
  const chip = el('span', { class: 'cam-door', title: `${label} дверь` }, [
    el('span', { class: 'cam-door__key', text: key }),
    state,
    lamp,
  ]);
  return { chip, state, lamp };
}

function syncDoor(view: DoorView, door: TabletDoorState | undefined): void {
  if (!door) {
    toggleClass(view.chip, 'is-closed', false);
    view.state.textContent = '—';
    return;
  }
  toggleClass(view.chip, 'is-closed', door.closed);
  view.state.textContent = door.closed ? 'закрыта' : 'открыта';
  toggleClass(view.lamp, 'is-on', door.lightOn);
}

export function createTablet(handlers: TabletHandlers): TabletView {
  const edgesLayer = document.createElementNS(SVG_NS, 'svg');
  edgesLayer.setAttribute('class', 'cam-graph__edges');
  edgesLayer.setAttribute('viewBox', '0 0 100 100');
  edgesLayer.setAttribute('preserveAspectRatio', 'none');
  edgesLayer.setAttribute('aria-hidden', 'true');

  const graph = el('div', { class: 'cam-graph', attrs: { role: 'group', 'aria-label': 'Карта камер' } }, [
    edgesLayer,
  ]);

  const leftDoor = createDoorChip('A', 'Левая');
  const rightDoor = createDoorChip('D', 'Правая');

  const selectedLabel = el('div', { class: 'cam-map-selected', text: 'CAM —' });
  const mapPanel = el('div', { class: 'cam-map' }, [
    el('div', { class: 'cam-map-head' }, [
      el('div', { class: 'map-title', text: 'Карта полигона' }),
      selectedLabel,
    ]),
    graph,
    el('div', { class: 'cam-office' }, [
      el('div', { class: 'cam-office__tag' }, [
        el('span', { class: 'cam-office__dot' }),
        el('span', { text: 'Офис — вы здесь' }),
      ]),
      el('div', { class: 'cam-office__doors' }, [leftDoor.chip, rightDoor.chip]),
    ]),
    el('div', { class: 'cam-legend' }, [
      el('span', { class: 'cam-legend__item' }, [el('span', { class: 'cam-legend__line' }), 'проход']),
      el('span', { class: 'cam-legend__item' }, [
        el('span', { class: 'cam-legend__line cam-legend__line--door' }),
        'дверь офиса',
      ]),
      el('span', { class: 'cam-legend__item' }, [el('span', { class: 'cam-legend__dot' }), 'подход к двери']),
    ]),
  ]);

  const feedHost = el('div', { class: 'feed-visual' });
  const feedStatic = el('div', { class: 'feed-static' });
  const feedScan = el('div', { class: 'feed-scan' });
  const feedLabel = el('div', { class: 'feed-label', text: 'CAM —' });
  const feedTime = el('div', { class: 'feed-label', text: 'Night — // —' });
  const feedSignal = el('div', { class: 'feed-corner', text: 'Signal 100%' });
  const feedJam = el('div', { class: 'feed-jam hidden' }, [
    el('span', { text: 'Сигнал потерян' }),
    el('span', { text: '// Глушение канала //' }),
  ]);

  const feed = el('div', { class: 'feed' }, [
    feedHost,
    feedStatic,
    feedScan,
    el('div', { class: 'feed-overlay' }, [
      el('div', { class: 'feed-top' }, [
        feedLabel,
        el('div', { class: 'feed-corner' }, [el('span', { class: 'dot' }), 'REC']),
      ]),
      el('div', { class: 'feed-bottom' }, [feedTime, feedSignal]),
    ]),
    feedJam,
  ]);

  const closeButton = el(
    'button',
    { class: 'btn btn--ghost', attrs: { type: 'button' }, title: 'Опустить планшет (Esc)' },
    ['Опустить'],
  );
  closeButton.addEventListener('click', () => handlers.onClose());

  const footer = el('div', { class: 'tablet-footer' }, [
    el('span', {
      class: 'hint',
      text: 'Клик по узлу камеры — переключить. Esc / «Опустить» — вернуться в офис.',
    }),
    closeButton,
  ]);

  const header = el('div', { class: 'tablet-header' }, [
    el('div', { class: 'title' }, [el('span', { class: 'dot' }), el('span', { text: 'Surveillance // Camera system' })]),
    el('div', { class: 'status' }, [
      el('span', { text: 'LIVE' }),
      el('span', { text: 'Night shift' }),
    ]),
  ]);

  const tablet = el('div', { class: 'tablet' }, [
    header,
    el('div', { class: 'tablet-body' }, [mapPanel, feed]),
    footer,
  ]);

  const root = el('div', { class: 'tablet-layer' }, [tablet]);
  root.addEventListener('click', (event) => {
    if (event.target === root) handlers.onClose();
  });

  let cameraSignature = '';
  const nodes = new Map<string, HTMLButtonElement>();
  let edges: EdgeView[] = [];

  const rebuildGraph = (cameras: readonly CameraInfo[]): void => {
    const graphRect = graph.getBoundingClientRect();
    const unitX = graphRect.width > 0 ? 100 / graphRect.width : 1;
    const unitY = graphRect.height > 0 ? 100 / graphRect.height : 1;

    const signature =
      cameras
        .map((camera) => {
          const placement = project(camera);
          return `${camera.id}:${camera.code}:${camera.name}:${Math.round(placement.x)}:${Math.round(placement.y)}:${(camera.connections ?? []).join(',')}`;
        })
        .join('|') + `@${Math.round(unitX * 100)}x${Math.round(unitY * 100)}`;
    if (signature === cameraSignature) return;
    cameraSignature = signature;

    nodes.clear();
    edges = [];
    for (const child of [...graph.children]) {
      if (child !== edgesLayer) child.remove();
    }
    edgesLayer.replaceChildren();

    const placed = new Map<string, { x: number; y: number }>();
    for (const camera of cameras) placed.set(camera.id, project(camera));
    placed.set(OFFICE_ID, OFFICE_POINT);

    const seen = new Set<string>();
    for (const camera of cameras) {
      const from = placed.get(camera.id);
      if (!from) continue;
      for (const other of camera.connections ?? []) {
        const to = placed.get(other);
        if (!to) continue;
        const key = [camera.id, other].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);

        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', edgePath(from, to, placed, [camera.id, other], unitX, unitY));
        path.setAttribute('class', 'cam-edge');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        edgesLayer.appendChild(path);
        edges.push({ path, from: camera.id, to: other, kind: 'room' });
      }
    }

    // Дверные подходы кабинета: CAM 4 — левая дверь, CAM 10 — правая.
    // Ведём их по «коридору» ниже CAM 11 и левее колонки CAM 5/8/11, чтобы
    // линии не проходили сквозь чужие комнаты.
    for (const { door, camera, label } of OFFICE_DOORS) {
      const to = placed.get(camera);
      if (!to) continue;
      const trunkY = OFFICE_POINT.y - 6;
      const corridorX = 32;
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute(
        'd',
        `M ${OFFICE_POINT.x} ${OFFICE_POINT.y} L ${OFFICE_POINT.x} ${trunkY} L ${corridorX} ${trunkY} L ${corridorX} ${to.y.toFixed(2)} L ${to.x.toFixed(2)} ${to.y.toFixed(2)}`,
      );
      path.setAttribute('class', 'cam-edge cam-edge--door');
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      path.setAttribute('data-door', door);
      const title = document.createElementNS(SVG_NS, 'title');
      title.textContent = label;
      path.appendChild(title);
      edgesLayer.appendChild(path);
      edges.push({ path, from: OFFICE_ID, to: camera, kind: 'door' });
    }

    for (const camera of cameras) {
      const { x, y } = placed.get(camera.id) ?? { x: 50, y: 50 };
      const button = el(
        'button',
        {
          class: 'cam-node',
          attrs: {
            type: 'button',
            'aria-label': readableCamera(camera),
            'data-camera': camera.id,
          },
          title: camera.description ?? readableCamera(camera),
          style: { left: `${x.toFixed(2)}%`, top: `${y.toFixed(2)}%` },
        },
        [
          el('span', { class: 'cam-node__chip' }, [
            el('span', { class: 'cam-node__id', text: shortCode(camera) }),
            el('span', { class: 'cam-node__flag', attrs: { 'aria-hidden': 'true' } }),
          ]),
          el('span', { class: 'cam-node__name', text: camera.name }),
        ],
      );
      button.addEventListener('click', () => handlers.onSelectCamera(camera.id));
      nodes.set(camera.id, button);
      graph.appendChild(button);
    }

    // Кабинет: показывает, откуда к нему подходят аниматроники.
    const office = el(
      'button',
      {
        class: 'cam-node cam-node--office',
        attrs: {
          type: 'button',
          'aria-label': 'Офис — вы здесь',
          'data-camera': OFFICE_ID,
        },
        title: 'Ваш кабинет. Левая дверь — CAM 4, правая — CAM 10.',
        style: { left: `${OFFICE_POINT.x.toFixed(2)}%`, top: `${OFFICE_POINT.y.toFixed(2)}%` },
      },
      [
        el('span', { class: 'cam-node__chip' }, [
          el('span', { class: 'cam-node__id', text: 'ОФИС' }),
          el('span', { class: 'cam-node__flag', attrs: { 'aria-hidden': 'true' } }),
        ]),
        el('span', { class: 'cam-node__name', text: 'вы здесь' }),
      ],
    );
    office.addEventListener('click', () => handlers.onClose());
    nodes.set(OFFICE_ID, office);
    graph.appendChild(office);
  };

  return {
    root,
    feedHost,
    update(props: TabletProps) {
      rebuildGraph(props.cameras);

      const occupied = new Set(props.occupied);
      for (const camera of props.cameras) {
        const node = nodes.get(camera.id);
        if (!node) continue;
        toggleClass(node, 'is-active', props.selectedId === camera.id);
        toggleClass(node, 'has-entity', occupied.has(camera.id));
        toggleClass(node, 'is-jammed', props.jammed);
      }

      const officeNode = nodes.get(OFFICE_ID);
      if (officeNode) {
        toggleClass(
          officeNode,
          'is-threat',
          OFFICE_DOORS.some(({ camera }) => occupied.has(camera)),
        );
        toggleClass(officeNode, 'is-jammed', props.jammed);
      }

      for (const edge of edges) {
        if (edge.kind === 'door') {
          // Дверной подход подсвечивается, когда в комнате перед дверью кто-то есть.
          toggleClass(edge.path, 'is-threat', occupied.has(edge.to));
          continue;
        }
        toggleClass(
          edge.path,
          'is-active',
          Boolean(props.selectedId) && (edge.from === props.selectedId || edge.to === props.selectedId),
        );
      }

      const selected = props.cameras.find((camera) => camera.id === props.selectedId);
      selectedLabel.textContent = selected ? readableCamera(selected) : 'CAM —';
      feedLabel.textContent = selected ? readableCamera(selected) : 'CAM —';
      feedTime.textContent = `${props.nightLabel} // ${props.timeLabel}`;

      syncDoor(leftDoor, props.doors?.left);
      syncDoor(rightDoor, props.doors?.right);

      const level = Math.max(0, Math.min(1, props.staticLevel));
      feedStatic.style.opacity = String(0.08 + level * 0.6);
      toggleClass(feedStatic, 'is-heavy', level > 0.45);
      toggleClass(feedJam, 'hidden', !props.jammed);
      feedSignal.textContent = props.jammed ? 'Signal lost' : `Signal ${Math.round((1 - level) * 100)}%`;
      feed.dataset.camera = selected?.id ?? '';
    },
  };
}
