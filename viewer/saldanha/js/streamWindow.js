// streamWindow.js — the Streaming widget's window, at the author's width:
//   half: over half the map, on the author's side, with a drag handle between the window and the map (like Scene
//         and Editing); the map stays usable beside it.
//   full: over the map and the panel.
// Narrow screens always get full width. It opens on a card for each section the author switched on (Cameras, Drones,
// Tracking; with only one it goes straight in), and tabs in its header switch between them. Cameras and Drones play
// video (streamPane.js); Tracking lists the feeds drawn on the map (trackingPane.js). Each time a section is shown,
// viewerApp.js checks its portal group and then fills it (showStreams, showTracking) or says why not (showGate).
// Closing stops the video; tracking feeds stay on the map until they're switched off. Pure UI.
import { el } from './utils.js';
import { icon } from './viewer.js';
import { STREAMING_SECTIONS, STREAMING_SECTION_IDS, VIDEO_SECTION_IDS } from './streams.js';
import { createStreamPane } from './streamPane.js';
import { createTrackingPane } from './trackingPane.js';
import { cardsWindow } from './cardsWindow.js';


/**
 * @param host      the positioned element to float in (.viewer-body)
 * @param options   { embedHosts, tracking: trackingLayers.js (the map side of Tracking) }
 * @param handlers  {
 *   onClose()                     people closed the window (close button or Escape)
 *   onPadding({ left?, right? })  keep the map's centre in the part the window leaves clear
 *   onSection(id)                 a section was chosen: check its group, then call showStreams, showTracking or showGate
 *   onSelectStream(id, stream)    a stream started playing (show its marker as chosen)
 *   onZoom(stream)                Show on map
 *   onLeaveVideo()                no video section is showing any more (clear the stream markers)
 *   onOpenChange(open)
 * }
 */
export function createStreamWindow(host, { embedHosts = [], tracking }, handlers) {
  let sections = [];            // the sections switched on, in order
  let summaries = {};           // id -> one line on its card

  const counts = {};
  const count = el('span', { class: 'muted stream-count' });
  const showCount = () => { count.textContent = shell.current() ? counts[shell.current()] ?? '' : ''; };
  const onCount = id => text => { counts[id] = text; showCount(); };

  const panes = {
    ...Object.fromEntries(VIDEO_SECTION_IDS.map(id => [id, createStreamPane({ section: id, words: STREAMING_SECTIONS[id], embedHosts }, {
      onSelect: st => handlers.onSelectStream?.(id, st),
      onZoom: st => handlers.onZoom?.(st),
      onCount: onCount(id)
    })])),
    tracking: createTrackingPane(tracking, { onCount: onCount('tracking') })
  };

  const statusText = el('span', {});
  const status = el('div', { class: 'stream-status', role: 'status', hidden: true }, statusText);
  const gate = el('div', { class: 'stream-gate', hidden: true });
  const stageHost = el('div', { class: 'stream-sections' }, ...Object.values(panes).map(p => p.node));

  function stopVideo() { for (const id of VIDEO_SECTION_IDS) panes[id].stop(); }

  function hideContent() {
    stopVideo();
    for (const p of Object.values(panes)) p.node.hidden = true;
    gate.hidden = true;
    shell.home.hidden = true;
  }

  // The cards, the tabs, the header and the lifecycle are the shell's (cardsWindow.js); the panes below are ours.
  const shell = cardsWindow({
    host, name: 'Streaming', className: 'stream-window', prefix: 'stream',
    openClass: 'stream-open', width: 'half', tabsLabel: 'Streaming sections', lead: 'Choose what to open:',
    gap: false, headExtra: [count], before: [status, gate], after: [stageHost],
    clearOnClose: true,       // viewerApp.js asks section() while the window is shut, to reopen on Tracking
    reopenSame: false,        // choosing the section already showing would restart its video and its group check
    titleOf: id => STREAMING_SECTIONS[id].title,
    tabOf: id => ({ children: [icon(id), el('span', {}, STREAMING_SECTIONS[id].title)] }),
    cardOf: id => ({ icon: icon(id), title: STREAMING_SECTIONS[id].title, blurb: STREAMING_SECTIONS[id].blurb, meta: summaries[id] }),
    onChoose: (id, previous) => {
      const leavingVideo = VIDEO_SECTION_IDS.includes(previous) && !VIDEO_SECTION_IDS.includes(id);
      hideContent();
      showCount();
      if (leavingVideo || id === 'tracking') handlers.onLeaveVideo?.();
      handlers.onSection?.(id);
    },
    onHome: previous => {
      hideContent();
      showCount();
      if (previous && VIDEO_SECTION_IDS.includes(previous)) handlers.onLeaveVideo?.();
    },
    onClose: () => handlers.onClose(),
    onBeforeClose: () => hideContent(),     // the video stops while the window is still up, as it always did
    onPadding: p => handlers.onPadding?.(p),
    onOpenChange: open => handlers.onOpenChange?.(open)
  });

  return {
    /**
     * The manifest's Streaming settings (call on every manifest; closes the window, forgets pasted streams and the
     * remembered section). @param cfg  manifest.streaming, or null when the widget is off
     */
    set(cfg) {
      shell.close();
      shell.frame.setConfig(cfg?.width === 'full' ? 'full' : 'half', cfg?.side === 'right' ? 'right' : 'left');
      sections = STREAMING_SECTION_IDS.filter(id => cfg?.[id]?.on === true);
      const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
      summaries = cfg ? {
        cameras: n(cfg.cameras.streams.length, 'camera', 'cameras'),
        drones: cfg.drones.demo ? 'Paste an address, or try the demo streams' : 'Paste a live stream\'s address',
        tracking: n(cfg.tracking.feeds.length, 'feed', 'feeds')
      } : {};
      for (const id of VIDEO_SECTION_IDS) panes[id].reset();
      panes.tracking.set(cfg?.tracking?.on ? cfg.tracking.feeds : []);
      for (const k of Object.keys(counts)) delete counts[k];
      shell.setItems(sections);
    },
    /** Open the window (on `id`, the remembered section, or the cards). */
    open: shell.open,
    close: shell.close,
    /** The results panel moved (or the map resized): place the window again, on the side left free. */
    relayout: shell.relayout,
    isOpen: shell.isOpen,
    width: shell.effectiveWidth,
    /** The section showing, or null. */
    section: shell.current,
    /** Cameras or Drones may be watched: list the streams (Drones: plus the address form). */
    showStreams(id, list) {
      if (id !== shell.current() || !VIDEO_SECTION_IDS.includes(id)) return;
      gate.hidden = true;
      panes[id].show(list);
    },
    /** Tracking may be seen: show the feeds (the first time, the ones marked visible go on the map). */
    showTracking() {
      if (shell.current() !== 'tracking') return;
      gate.hidden = true;
      panes.tracking.show();
    },
    /** People may not use this section (signed in, not in the group), or the check failed: say why. */
    showGate(id, message) {
      if (id !== shell.current()) return;
      hideContent();
      gate.replaceChildren(el('p', {}, message));
      gate.hidden = false;
    },
    /** Play this stream (a marker on the map was clicked). */
    selectStream(streamId) { const c = shell.current(); if (VIDEO_SECTION_IDS.includes(c)) panes[c].select(streamId); },
    /** A line over the window: checking access ('busy'), or a problem ('err'). '' hides it. */
    say(text, kind_ = '') {
      statusText.textContent = text;
      status.hidden = !text;
      status.className = `stream-status${kind_ ? ` ${kind_}` : ''}`;
    }
  };
}
