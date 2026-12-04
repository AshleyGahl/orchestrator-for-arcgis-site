// pointClustering.js — Point clustering: a point layer draws nearby features as one circle carrying how many it
// stands for, so a dense layer (meters, poles, service requests, trees) stays readable zoomed out and draws faster.
// The service is never published twice and the layer's own style is kept: the cluster circles take their colours from
// whatever style the layer is drawing with, so a layer that also has Layer styles re-clusters when the style changes.
// Pure: no DOM, no SDK, no fetch. Builds the featureReduction JSON (type 'cluster') that the viewer hands to the SDK,
// which autocasts it onto the layer.
//   manifest.pointClustering.layers["<layer key>"] = { radius, labels, viewerToggle }
//   radius        how far apart, in pixels on screen, features are still gathered into one cluster (RADIUS_MIN..RADIUS_MAX)
//   labels        the cluster circles carry their feature count
//   viewerToggle  the viewer's Layers list offers "Group nearby points", so people can switch clustering off
// Clicking is untouched: Details asks the service what is at that spot, so it still reports the features themselves
// however they are drawn (the viewer has no map popups of its own).
// Only single-point layers cluster: the SDK needs one place per feature, so a multipoint layer can't.
// A layer with no entry is not clustered: the entry is the switch, made when the author turns clustering on and
// removed when they turn it off. Only point layers can cluster, and only layers the browser draws itself (a feature,
// GeoJSON or CSV layer): a map service draws its own images, so its sublayers can't.
// Clustering is a 2D map's: the 3D scene window builds its own copies of layers and draws them unclustered.
import { geometryKind } from './layerStyles.js';

export const RADIUS_MIN = 20;
export const RADIUS_MAX = 200;
export const RADIUS_DEFAULT = 60;

/** A layer's clustering as it starts: on, with counts on the circles, and no viewer choice. */
export const newEntry = () => ({ radius: RADIUS_DEFAULT, labels: true, viewerToggle: false });

/** The radius as a whole number of pixels inside the allowed range; the default for anything that isn't a number. */
export const clampRadius = v => {
  const n = Number(v);
  if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(n)) return RADIUS_DEFAULT;
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, Math.round(n)));
};

// Multipoint is a point kind to layerStyles (one symbol draws it), but a cluster needs one place per feature, so the
// SDK clusters single points only.
const MULTIPOINT = new Set(['multipoint', 'esriGeometryMultipoint']);

/**
 * Whether this geometry can cluster: {} when it can, { why } when it can't (the sentence the editor and the viewer
 * both show). Only single points cluster; lines, polygons and multipoints have no one place to gather to.
 */
export function canCluster(geometryType) {
  if (MULTIPOINT.has(geometryType)) return { why: "its features are multipoints, and the SDK clusters single points only" };
  const kind = geometryKind(geometryType);
  if (kind === 'point') return {};
  if (!kind) return { why: `it isn't ${geometryType ? `a kind of layer that clusters (${geometryType})` : 'a layer with shapes'}` };
  return { why: `only point layers cluster, and this one draws ${kind}s` };
}

/** Problems with one layer's entry, as sentences. Used by manifest.js validate(). */
export function clusteringProblems(cfg) {
  const out = [];
  if (cfg == null || typeof cfg !== 'object' || Array.isArray(cfg)) return ['it must be an object.'];
  const r = cfg.radius;
  if (!Number.isInteger(r) || r < RADIUS_MIN || r > RADIUS_MAX) {
    out.push(`radius must be a whole number of pixels from ${RADIUS_MIN} to ${RADIUS_MAX}.`);
  }
  for (const k of ['labels', 'viewerToggle']) {
    if (typeof cfg[k] !== 'boolean') out.push(`${k} must be true or false.`);
  }
  return out;
}

/** The entry's one-line summary: "60px, with counts". */
export function describe(cfg) {
  if (!cfg) return 'not clustered';
  const parts = [`${cfg.radius ?? RADIUS_DEFAULT}px`];
  if (cfg.labels) parts.push('with counts');
  if (cfg.viewerToggle) parts.push('people may switch it off');
  return parts.join(', ');
}

/** The label class that writes a cluster's count on its circle. cluster_count is the SDK's own field on a cluster. */
const countLabel = () => ({
  deconflictionStrategy: 'none',
  labelPlacement: 'center-center',
  labelExpressionInfo: { expression: "Text($feature.cluster_count, '#,###')" },
  symbol: {
    type: 'text', color: '#ffffff', haloColor: '#434343', haloSize: '1px',
    font: { family: 'Noto Sans', size: '11px', weight: 'bold' }
  }
});

/**
 * One layer's clustering as featureReduction JSON for the SDK, or null when it isn't clustered. No symbol or renderer
 * is set, so the SDK works the cluster circles out from the layer's own style as it is drawing at the time.
 */
export function featureReductionFor(cfg) {
  if (!cfg) return null;
  return {
    type: 'cluster',
    clusterRadius: `${clampRadius(cfg.radius)}px`,
    ...(cfg.labels ? { labelingInfo: [countLabel()], labelsVisible: true } : { labelsVisible: false }),
    popupEnabled: false                    // the viewer has no map popups: clicking reports the features in Details
  };
}
