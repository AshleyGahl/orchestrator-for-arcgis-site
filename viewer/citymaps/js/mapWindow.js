// mapWindow.js — the size and position every window that floats over the map shares (Scene, Streaming, External
// pages, Downloads):
//   half: over half the map, on the author's side, with a drag handle between the window and the map (like Editing
//         and Swipe); the map stays usable beside it.
//   full: over the map and the panel.
// Narrow screens always get full width, because the map is then too small to share. The map's own padding goes out
// through onPadding, so its centre and extent stay in the part the window leaves clear.
//
// Attribute trace adds a third width, 'bottom' (along the bottom of the map): pass dockLabel for it.
//
// Editing (editWindow.js) lays itself out: it has its own narrow breakpoint and reloads its records on a resize.
// It still takes the map's box from mapRectOf, which is the one piece every window needs.
import { el, halfWindowLeft } from './utils.js';
import { DOCK_DEFAULT, dockGrip, dockRect, windowSide } from './resultsDock.js';

const HALF_MIN = 0.3, HALF_MAX = 0.7;          // the share of the map a half-width window may be dragged to
export const NARROW_PX = 640;          // below this the map is too small to share: the window opens at full width

/**
 * The handle people drag to share the map with a half-width window. Every such window has one, so the range it
 * reports to screen readers is HALF_MIN..HALF_MAX in one place; sideWindow hides it at the other widths.
 * @param label     the window, as it reads in "Drag to share the space between <label> and the map"
 * @param extraClass  the window's own class beside .ew-handle, for which side CSS puts it on
 */
export function resizeHandle({ label, extraClass = '' }) {
  return el('div', {
    class: `ew-handle${extraClass ? ` ${extraClass}` : ''}`, role: 'separator', tabindex: 0, 'aria-orientation': 'vertical',
    'aria-label': `Drag to share the space between ${label} and the map`,
    'aria-valuemin': HALF_MIN * 100, 'aria-valuemax': HALF_MAX * 100
  }, el('span', { class: 'ew-grip', 'aria-hidden': 'true' }));
}

/** The map's box relative to the positioned host it floats in (.viewer-body). */
export function mapRectOf(host) {
  const hostR = host.getBoundingClientRect(), m = (host.querySelector('.map') ?? host).getBoundingClientRect();
  return { left: m.left - hostR.left, top: m.top - hostR.top, width: m.width, height: m.height };
}

/**
 * Lays out one window over the map and keeps its inner edge draggable.
 *
 * @param host        the positioned element the window floats in (.viewer-body)
 * @param win         the window element (gets data-width and data-side, and inline geometry at half width)
 * @param handle      the drag handle between the window and the map (hidden at full width)
 * @param onPadding   fn({ left?, right? }) — how much of the map the window covers, so the map can keep its
 *                    centre in the rest. Called with {} at full width.
 * @param width       the width to start at, 'half' or 'full' (the author's setting arrives later through setConfig)
 * @param onResize    optional, called after a drag or an arrow-key resize has settled
 * @param dockLabel   optional; naming it allows a third width, 'bottom': along the bottom of the map, as tall as
 *                    people drag its grip (Attribute trace). The grip comes back as dockGrip for the caller to
 *                    place in the window.
 * @param fullCovers  what full width covers: 'body' (the default) covers the map and the side panel, through the
 *                    window's own `inset: 0` in CSS; 'map' covers the map only and leaves the panel showing, by
 *                    keeping the inline geometry (Editing).
 * @param onLayout    optional, called as fn(effectiveWidth, side) at the end of every layout, for the window's own
 *                    width buttons and data- attributes.
 * @returns { layout, mapRect, effectiveWidth, side, dockGrip, setWidth, setConfig }
 */
export function sideWindow({ host, win, handle, onPadding, width = 'half', onResize = null, dockLabel = null,
                             fullCovers = 'body', onLayout = null }) {
  let authorSide = 'left';        // the side the author chose for the half-width window
  let side = 'left';              // the side it opens on: the author's, unless the results panel holds it
  let ratio = 0.5;                // share of the map the half-width window takes
  let dockRatio = DOCK_DEFAULT;   // width 'bottom': the window's share of the map's height

  const mapRect = () => mapRectOf(host);
  const dock = dockLabel
    ? dockGrip({ host, mapRect, label: dockLabel, get: () => dockRatio, set: r => { dockRatio = r; layout(); } })
    : null;
  const effectiveWidth = () => (dock && width === 'bottom' ? 'bottom'
    : width === 'half' && mapRect().width >= NARROW_PX ? 'half' : 'full');
  const clamp = r => Math.min(HALF_MAX, Math.max(HALF_MIN, r));

  function layout() {
    side = windowSide(authorSide);        // a results panel down the left pushes it to the right
    const w = effectiveWidth();
    win.dataset.width = w;
    win.dataset.side = side;
    handle.hidden = w !== 'half';
    if (dock) dock.grip.hidden = w !== 'bottom';
    if (w === 'bottom') {
      const r = dockRect(mapRect(), dockRatio);
      Object.assign(win.style, { width: `${r.width}px`, height: `${r.height}px`, top: `${r.top}px`, left: `${r.left}px` });
      dock.sync();
      onPadding?.({ bottom: r.height });
      onLayout?.(w, side);
      return;
    }
    const m = mapRect();
    if (w === 'full') {
      if (fullCovers === 'map') Object.assign(win.style, { width: `${m.width}px`, height: `${m.height}px`, top: `${m.top}px`, left: `${m.left}px` });
      else for (const k of ['left', 'top', 'width', 'height']) win.style[k] = '';
      onPadding?.({});
      onLayout?.(w, side);
      return;
    }
    const px = Math.round(m.width * ratio);
    Object.assign(win.style, { width: `${px}px`, height: `${m.height}px`, top: `${m.top}px`, left: `${halfWindowLeft(m, px, side)}px` });
    handle.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    onPadding?.({ [side]: px });
    onLayout?.(w, side);
  }

  window.addEventListener('resize', () => { if (!win.hidden) layout(); });

  // Drag the inner edge to share the space between the window and the map. The pointer is captured, so frames
  // inside the window can't swallow it while the edge is dragged over them.
  handle.addEventListener('pointerdown', e => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    win.classList.add('is-resizing');
    const move = ev => {
      const m = mapRect(), hostR = host.getBoundingClientRect();
      const x = ev.clientX - hostR.left - m.left;
      ratio = clamp((side === 'left' ? x : m.width - x) / m.width);
      layout();
    };
    const up = () => {
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up);
      win.classList.remove('is-resizing');
      onResize?.();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });

  handle.addEventListener('keydown', e => {
    const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
    if (step == null) return;
    e.preventDefault();
    ratio = clamp(ratio + (side === 'left' ? step : -step));
    layout();
    onResize?.();
  });

  return {
    layout,
    mapRect,
    effectiveWidth,
    /** The side it is actually on: the author's, unless a results panel down the left pushed it over. */
    get side() { return side; },
    /** The grip for width 'bottom' (null without dockLabel): the caller places it in the window. */
    dockGrip: dock?.grip ?? null,
    /** People chose a width in the window itself (Editing's Half/Full buttons), rather than the author. */
    setWidth(next) {
      width = next;
      layout();
      onResize?.();
    },
    /**
     * The author's width and side for this manifest, already normalised by the caller (each window has its own
     * default). A new manifest starts the half-width share over at half the map.
     */
    setConfig(nextWidth, nextSide) {
      width = nextWidth;
      authorSide = nextSide;
      ratio = 0.5;
      dockRatio = DOCK_DEFAULT;
    }
  };
}
