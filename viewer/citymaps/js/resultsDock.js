// resultsDock.js — results tables docked over the map: a drawer the width of the map along its bottom, or a panel down
// the left of the map, each with a grip on its inner edge to drag it (or arrow keys on the grip). Details and Search
// (layout.resultsAt), spatial relationship windows (windowSize 'bottom'), Attribute trace (width 'bottom') and
// Address audit use it; the map is padded by the drawer, so a row's feature is zoomed to in the part left clear.
// A panel on the left also moves the half-width windows (Editing, Scene, Trace…) to the right (windowSide, dockAt).
// The geometry is pure (tested); dockGrip() makes the grip and only touches the DOM when called.

/** Where Details and Search show their results (manifest layout.resultsAt). People can switch in the viewer. */
export const RESULTS_PLACES = [
  ['panel', 'In the side panel'],
  ['left', 'In a panel down the left of the map'],
  ['bottom', 'Docked at the bottom of the map']
];
export const isResultsAt = v => RESULTS_PLACES.some(([id]) => id === v);

export const DOCK_MIN = 0.2, DOCK_MAX = 0.8, DOCK_DEFAULT = 0.4;
const DOCK_MIN_PX = 140;               // never shorter than a header and a couple of rows
const DOCK_STEP = 0.05;                // one arrow key on the grip

export const SIDE_MIN = 0.2, SIDE_MAX = 0.6, SIDE_DEFAULT = 0.32;
const SIDE_MIN_PX = 260;               // never narrower than a field and its value

/** A dock height ratio (of the map's height) kept within DOCK_MIN–DOCK_MAX; anything unusable is the default. */
export const dockRatio = r => (Number.isFinite(r) ? Math.min(DOCK_MAX, Math.max(DOCK_MIN, r)) : DOCK_DEFAULT);

/** A left panel's width ratio (of the map's width) kept within SIDE_MIN–SIDE_MAX; anything unusable is the default. */
export const sideRatio = r => (Number.isFinite(r) ? Math.min(SIDE_MAX, Math.max(SIDE_MIN, r)) : SIDE_DEFAULT);

/**
 * The drawer's box over the map. m: the map's box in the host's coordinates { left, top, width, height }.
 * @returns { left, top, width, height } in pixels, whole numbers
 */
export function dockRect(m, ratio) {
  const h = Math.min(m.height, Math.max(Math.min(DOCK_MIN_PX, m.height), Math.round(m.height * dockRatio(ratio))));
  return { left: Math.round(m.left), top: Math.round(m.top + m.height - h), width: Math.round(m.width), height: h };
}

/** The left panel's box: the map's full height down its left edge, as wide as the ratio says. */
export function sideRect(m, ratio) {
  const w = Math.min(m.width, Math.max(Math.min(SIDE_MIN_PX, m.width), Math.round(m.width * sideRatio(ratio))));
  return { left: Math.round(m.left), top: Math.round(m.top), width: w, height: Math.round(m.height) };
}

/** The box for a place ('left' or 'bottom'), from that place's own ratio. */
export const placeRect = (place, m, ratio) => (place === 'left' ? sideRect(m, ratio) : dockRect(m, ratio));

/** The ratio for the grip dragged to y (pixels from the host's top), the drawer's top edge following the pointer. */
export const ratioAt = (m, y) => dockRatio(m.height > 0 ? (m.top + m.height - y) / m.height : DOCK_DEFAULT);

/** The ratio for the grip dragged to x (pixels from the host's left), the panel's right edge following the pointer. */
export const sideRatioAt = (m, x) => sideRatio(m.width > 0 ? (x - m.left) / m.width : SIDE_DEFAULT);

/** The ratio after an arrow key on the grip (Up: taller, Down: shorter); null for any other key. */
export function ratioForKey(ratio, key) {
  const step = { ArrowUp: DOCK_STEP, ArrowDown: -DOCK_STEP }[key];
  return step == null ? null : dockRatio(dockRatio(ratio) + step);
}

/** The ratio after an arrow key on the left panel's grip (Right: wider, Left: narrower); null for any other key. */
export function sideRatioForKey(ratio, key) {
  const step = { ArrowRight: DOCK_STEP, ArrowLeft: -DOCK_STEP }[key];
  return step == null ? null : sideRatio(sideRatio(ratio) + step);
}

/** What each grip does: the edge it drags, the keys it takes and the range it reports to screen readers. */
const AXES = {
  horizontal: { min: DOCK_MIN, max: DOCK_MAX, verb: 'taller or shorter', coord: e => e.clientY, origin: r => r.top, at: ratioAt, forKey: ratioForKey, clamp: dockRatio },
  vertical: { min: SIDE_MIN, max: SIDE_MAX, verb: 'wider or narrower', coord: e => e.clientX, origin: r => r.left, at: sideRatioAt, forKey: sideRatioForKey, clamp: sideRatio }
};

/**
 * The grip on a docked drawer's inner edge.
 * @param host      the positioned element the drawer floats in (.viewer-body)
 * @param mapRect   () => the map's box in the host's coordinates
 * @param get, set  the current ratio, and a new one (set lays the drawer out again)
 * @param label     what the grip resizes, for screen readers
 * @param axis      'horizontal' (the bottom drawer's height) or 'vertical' (the left panel's width)
 */
export function dockGrip({ host, mapRect, get, set, label = 'results', axis = 'horizontal' }) {
  const ax = AXES[axis] ?? AXES.horizontal;
  const grip = document.createElement('div');
  grip.className = `dock-grip${axis === 'vertical' ? ' is-vertical' : ''}`;
  grip.tabIndex = 0;
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': axis === 'vertical' ? 'vertical' : 'horizontal', 'aria-label': `Drag to make the ${label} ${ax.verb}`,
    'aria-valuemin': ax.min * 100, 'aria-valuemax': ax.max * 100 })) grip.setAttribute(k, String(v));
  grip.append(Object.assign(document.createElement('span'), { className: 'dock-grip-bar' }));
  grip.addEventListener('pointerdown', e => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('is-resizing');
    const move = ev => set(ax.at(mapRect(), ax.coord(ev) - ax.origin(host.getBoundingClientRect())));
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.classList.remove('is-resizing'); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  });
  grip.addEventListener('keydown', e => {
    const r = ax.forKey(get(), e.key);
    if (r == null) return;
    e.preventDefault();
    set(r);
  });
  return { grip, sync: () => grip.setAttribute('aria-valuenow', String(Math.round(ax.clamp(get()) * 100))) };
}

/* ---------- Where the results panel is, for the windows that share the map ---------- */
// Details and Search in a panel down the left of the map would sit under a half-width window the author put on the
// left, so while that panel is open those windows open on the right instead. The viewer sets this as the panel opens
// and closes (viewer.js); each window reads it when it lays itself out (windowSide below).

let at = null;

/** The viewer's results panel opened at 'left' or 'bottom', or closed (null). */
export const setDockAt = place => { at = place === 'left' || place === 'bottom' ? place : null; };

/** Where the results panel is now: 'left', 'bottom' or null. */
export const dockAt = () => at;

/** A half-width window's side: the author's, unless the results panel already holds the left of the map. Pure. */
export const windowSide = (side, place = at) => (side === 'right' ? 'right' : place === 'left' ? 'right' : 'left');
