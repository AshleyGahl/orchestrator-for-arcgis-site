// navControls.js — the 2D map's own navigation buttons, under the SDK's +/-: Home (back to the web map's
// starting extent), Compass (turn the map upright again) and Previous / Next extent. The SDK has widgets for
// Home and Compass but none for extent history, so that part keeps its own list of where the view has been
// (extentHistory below: plain numbers, no SDK, tested in tests/nav-controls.test.mjs).
// The scene view gets these from the SceneView's own default UI, so this is the map view only.

const MAX_HISTORY = 40;

/** A viewpoint as plain numbers, so two can be compared and the list can be tested without the SDK. */
export function viewSnapshot(viewpoint) {
  const g = viewpoint?.targetGeometry;
  const p = g?.type === 'extent' ? g.center : g;
  return { x: p?.x ?? null, y: p?.y ?? null, scale: viewpoint?.scale ?? null, rotation: viewpoint?.rotation ?? 0 };
}

/** True when two snapshots are the same view: the same scale and turn, centred within about a pixel. */
export function sameView(a, b) {
  if (a?.scale == null || b?.scale == null || a.x == null || b.x == null) return false;
  const big = Math.max(a.scale, b.scale);
  if (Math.abs(a.scale - b.scale) > big / 100) return false;
  if (Math.abs((a.rotation ?? 0) - (b.rotation ?? 0)) > 0.5) return false;
  const near = big / 1000;                      // map units worth roughly a pixel at this scale
  return Math.abs(a.x - b.x) <= near && Math.abs(a.y - b.y) <= near;
}

/**
 * Where the view has been. push() records a place the person came to rest at (and ignores one that is the same
 * view as the current entry); back() and forward() walk the list and return the entry to go to, or null when
 * there is nowhere to go. A push after going back drops the entries ahead of it, as a browser's history does.
 */
export function extentHistory(max = MAX_HISTORY) {
  const items = [];                             // [{ snapshot, viewpoint }], oldest first
  let at = -1;
  return {
    get length() { return items.length; },
    get index() { return at; },
    canBack: () => at > 0,
    canForward: () => at >= 0 && at < items.length - 1,
    push(snapshot, viewpoint = null) {
      if (snapshot?.scale == null) return false;
      if (at >= 0 && sameView(items[at].snapshot, snapshot)) return false;
      items.splice(at + 1);                     // going somewhere new ends the forward trail
      items.push({ snapshot, viewpoint });
      while (items.length > max) items.shift();
      at = items.length - 1;
      return true;
    },
    back() { if (at <= 0) return null; at -= 1; return items[at]; },
    forward() { if (at < 0 || at >= items.length - 1) return null; at += 1; return items[at]; },
    clear() { items.length = 0; at = -1; }
  };
}

/** One button in the SDK's own widget style (its icon font ships with the SDK's main.css). */
function navButton(label, icon, onclick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'esri-widget--button';
  b.title = label;
  b.setAttribute('aria-label', label);
  const ico = document.createElement('span');
  ico.className = `esri-icon ${icon}`;
  ico.setAttribute('aria-hidden', 'true');
  b.append(ico);
  b.addEventListener('click', onclick);
  return b;
}

/**
 * Put Home, Compass and Previous / Next extent on the view, under the zoom buttons.
 * @param view  a MapView (not yet ready is fine)
 * @param SDK   { Home, Compass, reactiveUtils }
 * @returns {{ setHome(viewpoint): void, reset(): void, destroy(): void }}
 */
export function mountNavControls(view, SDK) {
  const home = new SDK.Home({ view });
  const compass = new SDK.Compass({ view });
  const history = extentHistory();
  let navigating = false;                       // a goTo of ours is in flight: its arrival isn't a new place

  const back = navButton('Previous extent', 'esri-icon-left-arrow', () => travel(history.back()));
  const forward = navButton('Next extent', 'esri-icon-right-arrow', () => travel(history.forward()));
  const group = document.createElement('div');
  group.className = 'esri-component esri-widget nav-history';
  group.append(back, forward);

  const refresh = () => { back.disabled = !history.canBack(); forward.disabled = !history.canForward(); };

  // Record where the view is now. Also called when the view opens and when a web map is applied: the view is
  // already stationary then, and a goTo without animation never leaves that state, so no watch would see it.
  // A view that hasn't drawn yet has no viewpoint, and nothing is recorded.
  const record = () => {
    const vp = view.viewpoint;
    if (vp) history.push(viewSnapshot(vp), vp.clone());
    refresh();
  };
  refresh();
  view.when().then(record, () => {});

  async function travel(entry) {
    if (!entry) return;
    refresh();
    navigating = true;
    try { await view.goTo(entry.viewpoint ?? entry.snapshot); }
    catch { navigating = false; }               // interrupted (the person panned): the next rest is a new place
  }

  const handles = [
    SDK.reactiveUtils.watch(() => view.stationary, stationary => {
      if (!stationary) return;
      if (navigating) { navigating = false; refresh(); }   // we put the view here; it is already in the list
      else record();                                      // the person came to rest somewhere new
    })
  ];

  view.ui.add(home, 'top-left');
  view.ui.add(compass, 'top-left');
  view.ui.add(group, 'top-left');

  return {
    /** The extent the Home button goes to: the web map's own starting viewpoint. */
    setHome(viewpoint) { if (viewpoint) home.viewpoint = viewpoint; },
    /** A different web map in the same view: the places the person went in the old one no longer apply. */
    reset() { history.clear(); navigating = false; record(); },
    destroy() {
      handles.forEach(h => h.remove());
      view.ui.remove(home); view.ui.remove(compass); view.ui.remove(group);
      home.destroy(); compass.destroy();
      group.remove();
    }
  };
}
