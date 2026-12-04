// pointClusteringLive.js — Point clustering in the viewer: for each layer set up in manifest.pointClustering, gathers
// its nearby points into one circle (the SDK's featureReduction) and, where the author allowed it, lets people switch
// that off again from the Layers list. The cluster circles carry no colours of their own: the SDK works them out from
// the layer's own style, so when Layer styles switches the layer to another style the clustering is set again and the
// circles follow. Nothing is queried here.
import * as map from './map.js';
import * as layerStyles from './layerStylesLive.js';
import { featureReductionFor } from './pointClustering.js';
import { liveRegistry } from './liveRegistry.js';

let unwatch = null;             // stops listening for style changes

// Which layers are set up, which are prepared, and dropping out when the map is set up again (liveRegistry.js).
// A state here is { handle, json, on }.
const reg = liveRegistry({
  label: 'Point clustering', fallback: 'keeps its own points', prepare,
  accept: cfg => Boolean(cfg),
  onStop: () => { unwatch?.(); unwatch = null; },
  // A new style means new colours for the circles: setting featureReduction again makes the SDK work them out afresh.
  onStart: count => { if (count) unwatch = layerStyles.onChange(key => { if (reg.state(key)) reapply(key); }); }
});

/** Forget every layer (before the map is set up again). The clusters stay on the old layers, which are replaced. */
export const stop = reg.stop;

/**
 * Start for the layers in pointClustering ({ layers: { key: { radius, … } } }), leaving out keys skip(key) is true for.
 * Synchronous for has() and offers(): call it before the Layers list is built. Each layer then clusters on its own.
 */
export const start = reg.start;

async function prepare(key, cfg, live) {
  await layerStyles.ready(key);            // the layer's start style first, so the circles start with its colours
  const handle = await map.clusterLayer(key);
  if (!live() || !handle) return null;                    // not in the map (a group-only or skipped service)
  if (handle.why) { console.warn(`Point clustering: "${handle.title ?? key}" isn't clustered: ${handle.why}.`); return null; }
  const json = featureReductionFor(cfg);
  if (!json) return null;
  handle.setFeatureReduction(json);
  return { handle, json, on: true };
}

/** Put the clustering on again (a fresh object, so the SDK re-reads the layer's style) while it's switched on. */
function reapply(key) {
  const state = reg.state(key);
  if (!state?.on) return;
  state.handle.setFeatureReduction({ ...state.json });
}

/** True when the layer is set up to cluster (it may still turn out that it can't, once it's checked). */
export const has = reg.has;

/** True when people may switch this layer's clustering off themselves (the author allowed it). */
export const offers = key => reg.config(key)?.viewerToggle === true;

/** Resolves once the layer is clustered; immediately for a layer that isn't set up to. */
export const ready = reg.ready;

/** Whether the layer is clustering right now. False for a layer that never could. */
export const on = key => reg.state(key)?.on === true;

/** Switch this layer's clustering on or off for the rest of the visit. Returns what it ended up as. */
export async function set(key, wanted) {
  const state = await reg.prepared(key);
  if (!state) return false;
  state.on = Boolean(wanted);
  state.handle.setFeatureReduction(state.on ? { ...state.json } : null);
  return state.on;
}
