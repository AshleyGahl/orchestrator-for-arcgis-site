// cardsWindow.js — the shell the three "pick one of several things" windows over the map share: Streaming
// (streamWindow.js), External pages (pagesWindow.js) and Downloads (downloadsWindow.js). Each opens on a card per
// item, or straight into the only one there is; tabs in the header switch between them; the header carries the
// window's name, the item's name when there is one, the window's own buttons and Close.
//
// This module owns the chrome and the lifecycle — the window element, the tab strip, the cards, which item is
// showing, open, close and where the focus lands — and nothing about what an item IS. The window supplies the
// pieces through titleOf/tabOf/cardOf and does its own work in onChoose and onHome.
//
// Size and position come from mapWindow.js sideWindow, as they do for every window over the map.
import { el, fill } from './utils.js';
import { stackWindow } from './windowStack.js';
import { sideWindow, resizeHandle } from './mapWindow.js';
import { fillTabs } from './tabStrip.js';

/**
 * @param host        the positioned element to float in (.viewer-body)
 * @param name        the window's name: its aria-label, its Close button, and the heading when several items show
 * @param className   the window element's classes (e.g. 'pages-window downloads-window')
 * @param prefix      the CSS prefix its parts use: 'pages' or 'stream'
 * @param openClass   the class the host wears while the window is open (e.g. 'downloads-open')
 * @param width       the width to start at before the manifest arrives, 'half' or 'full'
 * @param tabsLabel   the tab strip's aria-label
 * @param lead        the line above the cards, e.g. 'Choose a list:'
 * @param gap         true to push the header's buttons to the right with a spacer (Streaming puts a count there)
 * @param headExtra   the window's own header nodes, between the tabs and Close
 * @param before      nodes between the header and the cards (Streaming's status line and gate)
 * @param after       nodes between the cards and the drag handle (each window's stage)
 * @param handleClass the drag handle's class beside .ew-handle
 * @param clearOnClose  true to forget which item was showing when the window closes (Streaming; `current` then
 *                      answers null, which viewerApp.js relies on to reopen Tracking)
 * @param reopenSame  false to leave an already-open window alone when open() names the item it is already on
 *                    (Streaming: choosing again would restart the video and the group check)
 * @param titleOf     id => the item's name, for the heading when it is the only item
 * @param tabOf       id => the tab, as fillTabs takes it ({ label, title } or { children })
 * @param cardOf      id => { icon, title, blurb, meta } for its card
 * @param onChoose    (id, previous) => the window's own work once an item is showing
 * @param onHome      previous => the window's own work as the cards come up: current is already null, and the
 *                    cards are drawn and focused after it returns, so hiding content here cannot steal the focus
 * @param onBeforeClose  () => the window's own work while it is still showing (Streaming stops its video)
 * @param onTabs      () => after every redraw of the tabs, for header buttons that follow the item showing
 * @param onClose     () => people closed the window (the Close button or Escape)
 * @param onPadding, onOpenChange  as sideWindow and the other windows over the map
 * @returns the chrome, the frame, and the lifecycle: see the object at the end
 */
export function cardsWindow({
  host, name, className, prefix = 'pages', openClass, width = 'half', tabsLabel, lead,
  gap = true, headExtra = [], before = [], after = [], handleClass = `${prefix}-handle`,
  clearOnClose = false, reopenSame = true,
  titleOf, tabOf, cardOf,
  onChoose, onHome, onTabs, onClose, onBeforeClose, onPadding, onOpenChange
}) {
  let ids = [];                 // the items, in order
  let current = null;           // the item showing (null: the cards)
  let last = null;              // remembered for this manifest, so reopening goes back to it

  const title = el('strong', { class: `${prefix}-heading` }, name);
  const tabs = el('div', { class: `${prefix}-tabs`, role: 'tablist', 'aria-label': tabsLabel ?? name });
  const closeBtn = el('button', {
    type: 'button', class: `icon-btn ${prefix}-close`, 'aria-label': `Close ${name}`, title: `Close ${name}`,
    onclick: () => onClose?.()
  }, '×');
  const head = el('header', { class: `${prefix}-head` },
    title, tabs, gap ? el('span', { class: `${prefix}-gap` }) : null, ...headExtra, closeBtn);
  const home = el('div', { class: `${prefix}-home`, hidden: true });
  const handle = resizeHandle({ label: name, extraClass: handleClass });
  const win = el('section', { class: className, role: 'region', 'aria-label': name, hidden: true },
    head, ...before, home, ...after, handle);
  host.append(win);
  stackWindow(win);                     // the window opened or clicked last is on top (windowStack.js)

  // Size, position and the draggable inner edge, shared with the other windows over the map (mapWindow.js).
  const frame = sideWindow({ host, win, handle, width, onPadding: p => onPadding?.(p) });
  const { layout } = frame;

  // A page playing video full screen takes Escape for itself; the window must not close underneath it.
  win.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.fullscreenElement) return;
    e.stopPropagation();
    onClose?.();
  });

  /** The heading names the only item there is; with several, the window, and the tabs tell them apart. */
  function renderTabs() {
    tabs.hidden = ids.length < 2;
    title.textContent = ids.length === 1 ? titleOf(ids[0]) : name;
    fillTabs(tabs, ids.map(id => ({ key: id, ...tabOf(id) })), { current, choose, className: `seg-btn ${prefix}-tab` });
    onTabs?.();
  }

  /** The cards: one per item, the first one focused so Escape closes the window from there. */
  function showHome() {
    const previous = current;
    current = null;
    onHome?.(previous);
    renderTabs();
    fill(home,
      el('p', { class: `${prefix}-home-lead` }, lead),
      el('div', { class: `${prefix}-cards` }, ids.map(id => {
        const c = cardOf(id);
        return el('button', { type: 'button', class: `${prefix}-card`, onclick: () => choose(id) },
          c.icon,
          el('span', { class: `${prefix}-card-title` }, c.title),
          c.blurb ? el('span', { class: `muted ${prefix}-card-blurb` }, c.blurb) : null,
          c.meta ? el('span', { class: `${prefix}-card-meta` }, c.meta) : null);
      })));
    home.hidden = false;
    home.querySelector(`.${prefix}-card`)?.focus({ preventScroll: true });
  }

  function choose(id) {
    if (!ids.includes(id)) return;
    const previous = current;
    current = id;
    last = id;
    home.hidden = true;
    renderTabs();
    onChoose?.(id, previous);
  }

  /** Open on `id`, on the only item there is, on the one showing, or on the cards. */
  function open(id = null) {
    const wasOpen = !win.hidden;
    if (!wasOpen) {
      win.hidden = false;
      host.classList.add(openClass);
      layout();
      onOpenChange?.(true);
    }
    const to = ids.includes(id) ? id : ids.length === 1 ? ids[0] : wasOpen ? current : last;
    if (to != null && ids.includes(to)) { if (reopenSame || to !== current || !wasOpen) choose(to); }
    else showHome();
    // The focus has to land INSIDE the window, or Escape never reaches it. With one item the tab strip is hidden,
    // and focusing a button inside a hidden strip does nothing — so Close takes it. The cards keep their own focus.
    if (!wasOpen && to != null) (tabs.hidden ? closeBtn : tabs.querySelector('[aria-selected="true"]') ?? closeBtn).focus({ preventScroll: true });
  }

  function close() {
    if (win.hidden) return;
    onBeforeClose?.();
    win.hidden = true;
    host.classList.remove(openClass);
    if (clearOnClose) current = null;
    onPadding?.({});
    onOpenChange?.(false);
  }

  return {
    win, head, title, tabs, closeBtn, home, frame, layout,
    effectiveWidth: frame.effectiveWidth,
    /** The items this manifest has, in order; closes nothing — the caller's set() does that first. */
    setItems(next) {
      ids = next ?? [];
      current = last = null;
      renderTabs();
    },
    renderTabs,
    showHome,
    choose,
    open,
    close,
    isOpen: () => !win.hidden,
    /** The item showing, or null. */
    current: () => current,
    /** Place the window again (the results panel moved, or the map resized). */
    relayout: () => { if (!win.hidden) layout(); }
  };
}
