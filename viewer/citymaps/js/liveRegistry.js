// liveRegistry.js — the bookkeeping Layer styles (layerStylesLive.js) and Point clustering (pointClusteringLive.js)
// both do for the layers they look after, in one place.
//
// Both are told a manifest block of { layers: { key: cfg } } when the map is set up, have to answer has(key)
// straight away so the Layers list can be built, and only then get each layer ready on its own — a slow job that
// must drop out quietly if the map is set up again (a sign-in, a new manifest) while it is still running. That is
// three maps and a generation counter each, written twice.
//
// A registry holds, per layer key: its config, the promise of its preparation, and the state that preparation
// returned once it has. prepare(key, cfg, live) does the module's own work; live() is false as soon as a later
// start() (or stop()) has moved on, and prepare should return null then, as it should for a layer it can't handle.
// Nothing is queried here, and nothing is undone on stop(): the layers themselves are replaced with the map.

/**
 * @param label     what to call this in a warning, e.g. 'Layer styles'
 * @param fallback  what a layer falls back to when preparing it fails, e.g. 'keeps its own style'
 * @param prepare   async (key, cfg, live) => state | null
 * @param accept    cfg => false to leave a layer out of the registry altogether (it is then not `has`)
 * @param onStop    () => the module's own clearing up, after the maps are emptied
 * @param onStart   count => the module's own setting up, once the registry is filled
 */
export function liveRegistry({ label, fallback, prepare, accept = () => true, onStop, onStart }) {
  let run = 0;                    // bumped by stop(): anything from an earlier start() drops out
  const configs = new Map();      // layer key -> its config from the manifest
  const pending = new Map();      // layer key -> Promise<state|null>
  const settled = new Map();      // layer key -> state, once prepared

  /** Forget every layer (before the map is set up again). */
  function stop() {
    run++;
    configs.clear();
    pending.clear();
    settled.clear();
    onStop?.();
  }

  /**
   * Start for the layers in `block` ({ layers: { key: cfg } }), leaving out keys skip(key) is true for.
   * Synchronous as far as has(): call it before the Layers list is built. Each layer then gets ready on its own.
   */
  function start(block, skip = () => false) {
    stop();
    const id = run;
    const live = () => id === run;
    for (const [key, cfg] of Object.entries(block?.layers ?? {})) {
      if (skip(key) || !accept(cfg)) continue;
      configs.set(key, cfg);
      pending.set(key, prepare(key, cfg, live)
        .catch(e => { console.warn(`${label}: "${key}" ${fallback}`, e); return null; })
        .then(state => { if (live() && state) settled.set(key, state); return live() ? state : null; }));
    }
    onStart?.(configs.size);
  }

  return {
    stop,
    start,
    /** True when the layer is set up for this (it may still turn out it can't be, once it's prepared). */
    has: key => configs.has(key),
    /** Resolves once the layer is prepared; immediately for a layer that isn't set up for this. */
    ready: async key => { await pending.get(key); },
    /** The layer's config from the manifest, or undefined. */
    config: key => configs.get(key),
    /** What preparing the layer returned, or undefined: ready now, no waiting. */
    state: key => settled.get(key),
    /** The promise of the layer's state, to await where the caller can: undefined for a layer not in the registry. */
    prepared: key => pending.get(key)
  };
}
