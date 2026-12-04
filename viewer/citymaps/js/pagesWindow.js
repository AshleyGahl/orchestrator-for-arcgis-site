// pagesWindow.js — the External pages widget's window, at the author's width:
//   half: over half the map, on the author's side, with a drag handle between the window and the map (like Streaming,
//         Scene and Editing); the map stays usable beside it.
//   full: over the map and the panel.
// Narrow screens always get full width. It opens on a card for each page (with only one it goes straight in), and tabs
// in its header switch between them. Each page opens in a sandboxed frame (externalPages.js pageFrame) the first time
// it's shown and stays loaded while the window is closed or another page shows, so people don't lose their place in it;
// a new manifest starts again. A GIS viewer page (followMap) opens where the map is looking: its address is filled
// from handlers.position() the first time it's shown, and again when it's shown after the map has moved (or with Go to
// the map's position); otherwise people find it where they left it. Pure UI.
import { el } from './utils.js';
import { svgIcon } from './viewer.js';
import { pageFrame, pageHost, fillMapPosition } from './externalPages.js';
import { cardsWindow } from './cardsWindow.js';

const PAGE_ICON = '<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><path d="M2.5 7h15"/><circle cx="5" cy="5.25" r=".5" fill="currentColor"/><circle cx="7" cy="5.25" r=".5" fill="currentColor"/>';
const RELOAD_ICON = '<path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9"/><path d="M14.5 3v3.5H11"/>';
const MAP_ICON = '<circle cx="10" cy="10" r="5.5"/><circle cx="10" cy="10" r="1.5" fill="currentColor"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/>';
const NEW_TAB_ICON = '<path d="M11 3.5h5.5V9"/><path d="M16.5 3.5 9.5 10.5"/><path d="M14 12v3.5a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H8"/>';

/**
 * @param host      the positioned element to float in (.viewer-body)
 * @param handlers  {
 *   onClose()                     people closed the window (close button or Escape)
 *   onPadding({ left?, right? })  keep the map's centre in the part the window leaves clear
 *   onOpenChange(open)
 *   position()                    Promise of where the map is looking ({ lon, lat, zoom, scale, xmin, ymin, xmax, ymax },
 *                                 WGS 84), or of null when it can't be told; asked for followMap pages only
 * }
 */
export function createPagesWindow(host, handlers) {
  let pages = [];               // [{ id, title, url, description, followMap }] in order
  const frames = new Map();     // page id -> its iframe, once shown
  const shown = new Map();      // page id -> the address its frame was last sent to (followMap: with the map's position)
  let pick = 0;                 // the latest choose(), so an older one that's still waiting for the position gives way

  const reloadBtn = el('button', { type: 'button', class: 'icon-btn pages-act', title: 'Reload the page', 'aria-label': 'Reload the page', onclick: () => reload() }, svgIcon(RELOAD_ICON));
  const mapBtn = el('button', { type: 'button', class: 'icon-btn pages-act', title: 'Go to the map\'s position', 'aria-label': 'Go to the map\'s position', onclick: () => goToMap() }, svgIcon(MAP_ICON));
  const newTab = el('a', { class: 'icon-btn pages-act', target: '_blank', rel: 'noopener', title: 'Open in a new tab', 'aria-label': 'Open in a new tab' }, svgIcon(NEW_TAB_ICON));
  const stage = el('div', { class: 'pages-stage' });
  const footHost = el('span', {});
  const foot = el('p', { class: 'pages-foot muted', hidden: true }, footHost,
    ' Blank, or refusing to connect? Some sites don\'t allow being shown inside another page: open it in a new tab.');
  const FOLLOW_NOTE = ' Opens where the map is looking.';

  const pageOf = id => pages.find(p => p.id === id) ?? null;

  // The cards, the tabs, the header and the lifecycle are the shell's (cardsWindow.js); the frames below are ours.
  const shell = cardsWindow({
    host, name: 'External pages', className: 'pages-window', prefix: 'pages',
    openClass: 'pages-open', width: 'full', lead: 'Choose a page to open:',
    headExtra: [mapBtn, reloadBtn, newTab], after: [stage, foot],
    titleOf: id => pageOf(id).title,
    tabOf: id => ({ label: pageOf(id).title, title: pageOf(id).description || pageHost(pageOf(id).url) }),
    cardOf: id => {
      const p = pageOf(id);
      return { icon: svgIcon(PAGE_ICON), title: p.title, blurb: p.description, meta: pageHost(p.url) };
    },
    onTabs: () => renderActions(),
    onChoose: id => showPage(id),
    onHome: () => { stage.hidden = true; },
    onClose: () => handlers.onClose(),
    onPadding: p => handlers.onPadding?.(p),
    onOpenChange: open => handlers.onOpenChange?.(open)
  });

  /** The header's Reload and Open in a new tab, and the footer, follow the page showing. */
  function renderActions() {
    const p = pageOf(shell.current());
    reloadBtn.hidden = newTab.hidden = foot.hidden = !p;
    mapBtn.hidden = !p?.followMap;
    if (!p) return;
    newTab.href = shown.get(p.id) ?? (p.followMap ? fillMapPosition(p.url, null) : p.url);
    footHost.textContent = `From ${pageHost(p.url)}.${p.followMap ? FOLLOW_NOTE : ''}`;
  }

  /** The address to open a page at: as written, or (followMap) with where the map is looking now. */
  const srcFor = async p => (p.followMap ? fillMapPosition(p.url, await Promise.resolve(handlers.position?.()).catch(() => null)) : p.url);

  /** Load an address in a frame from scratch (setting the same src again wouldn't reload a page that changed its own address). */
  function load(frame, src) {
    frame.src = 'about:blank';
    requestAnimationFrame(() => { frame.src = src; });
  }

  /**
   * Show a page: its frame is made (and starts loading) the first time; after that it's shown as people left it,
   * unless it follows the map and the map has moved since: then it opens again where the map is now.
   */
  async function showPage(id) {
    const p = pageOf(id);
    if (!p) return;
    stage.hidden = false;
    for (const [fid, f] of frames) f.hidden = fid !== id;
    renderActions();
    const n = ++pick;
    const src = await srcFor(p);
    if (n !== pick || pageOf(id) !== p) return;
    const frame = frames.get(id);
    if (!frame) {
      const made = el('iframe', { class: 'pages-frame', src, title: p.title, ...pageFrame(src, location.origin) });
      made.hidden = shell.current() !== id;
      frames.set(id, made);
      stage.append(made);
    } else if (src !== shown.get(id)) load(frame, src);
    shown.set(id, src);
    renderActions();
  }

  /** Go to the map's position: the page opens again where the map is looking, even if the map hasn't moved. */
  async function goToMap() {
    const p = pageOf(shell.current()), frame = frames.get(shell.current());
    if (!p?.followMap || !frame) return;
    const src = await srcFor(p);
    if (pageOf(shell.current()) !== p) return;
    load(frame, src);
    shown.set(p.id, src);
    renderActions();
  }

  function reload() {
    const p = pageOf(shell.current()), frame = frames.get(shell.current());
    if (!p || !frame) return;
    load(frame, shown.get(p.id) ?? p.url);
  }

  return {
    /**
     * The manifest's External pages settings (call on every manifest; closes the window and unloads the pages).
     * @param cfg  manifest.externalPages, or null when the widget is off
     */
    set(cfg) {
      shell.close();
      shell.frame.setConfig(cfg?.width === 'half' ? 'half' : 'full', cfg?.side === 'right' ? 'right' : 'left');
      pages = cfg?.pages ?? [];
      for (const f of frames.values()) f.remove();
      frames.clear();
      shown.clear();
      pick++;
      shell.setItems(pages.map(p => p.id));
    },
    /** Open the window (on page `id`, the remembered page, or the cards). */
    open: shell.open,
    close: shell.close,
    /** The results panel moved (or the map resized): place the window again, on the side left free. */
    relayout: shell.relayout,
    isOpen: shell.isOpen,
    width: shell.effectiveWidth
  };
}
