// downloadsWindow.js — the Downloads widget's window, at the author's width (half: beside the map, with a drag handle;
// full: over the map and the panel; narrow screens always full), like External pages. It opens on a card for each
// download page (with only one it goes straight in), and tabs in its header switch between them. Each page is a
// table of its items (name, type, count, dates; downloads.js downloadTable), read the first time it's shown through
// handlers.load and kept until Reload or a new manifest, with a filter box over it. Pure UI.
import { el, fill, formatNumber } from './utils.js';
import { svgIcon } from './viewer.js';
import { dataTable } from './resultsView.js';
import { downloadTable, filterRows, sourceHost, defaultCountLabel, itemCount, COUNT_NOTE } from './downloads.js';
import { cardsWindow } from './cardsWindow.js';

const LIST_ICON = '<path d="M10 3v9"/><path d="m6.5 8.5 3.5 3.5 3.5-3.5"/><path d="M3.5 13.5v2a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-2"/>';
const RELOAD_ICON = '<path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9"/><path d="M14.5 3v3.5H11"/>';

/**
 * @param host      the positioned element to float in (.viewer-body)
 * @param handlers  {
 *   onClose()                     people closed the window (close button or Escape)
 *   onPadding({ left?, right? })  keep the map's centre in the part the window leaves clear
 *   onOpenChange(open)
 *   load(source)                  Promise of { rows, more, from } (downloadsLoad.js)
 *   signIn(error, retry)          a secured list: offer the sign-in (error: auth.AuthRequiredError), then retry()
 *   isAuthError(error)
 *   locale                        number formatting (CONFIG.numberLocale)
 * }
 */
export function createDownloadsWindow(host, handlers) {
  let pages = [];               // manifest.downloads.pages
  let generation = 0;           // a new manifest: answers still on their way for the old one are dropped
  const lists = new Map();      // page id -> { status: 'loading'|'ready'|'error'|'auth', rows, more, from, error, filter }

  const pageOf = id => pages.find(p => p.id === id) ?? null;

  const reloadBtn = el('button', { type: 'button', class: 'icon-btn pages-act', title: 'Read the list again', 'aria-label': 'Read the list again', onclick: () => shell.current() && read(shell.current()) }, svgIcon(RELOAD_ICON));
  const stage = el('div', { class: 'downloads-stage', hidden: true });

  // The cards, the tabs, the header and the lifecycle are the shell's (cardsWindow.js); the list below is ours.
  const shell = cardsWindow({
    host, name: 'Downloads', className: 'pages-window downloads-window', prefix: 'pages',
    openClass: 'downloads-open', width: 'half', tabsLabel: 'Download pages', lead: 'Choose a list:',
    headExtra: [reloadBtn], after: [stage],
    titleOf: id => pageOf(id).title,
    tabOf: id => ({ label: pageOf(id).title, title: pageOf(id).description || sourceHost(pageOf(id).source) }),
    cardOf: id => {
      const p = pageOf(id);
      return { icon: svgIcon(LIST_ICON), title: p.title, blurb: p.description, meta: sourceHost(p.source) };
    },
    onTabs: () => { reloadBtn.hidden = !shell.current(); },
    onChoose: id => { stage.hidden = false; if (!lists.has(id)) read(id); else paint(); },
    onHome: () => { stage.hidden = true; },
    onClose: () => handlers.onClose(),
    onPadding: p => handlers.onPadding?.(p),
    onOpenChange: open => handlers.onOpenChange?.(open)
  });

  /** Read a page's list (again), then show it if it's still the one showing. */
  async function read(id) {
    const p = pageOf(id);
    if (!p) return;
    const n = generation;
    const filter = lists.get(id)?.filter ?? '';
    lists.set(id, { status: 'loading', rows: [], filter });
    if (shell.current() === id) paint();
    let state;
    try {
      const { rows, more, from } = await handlers.load(p.source);
      state = { status: 'ready', rows, more, from, filter };
    } catch (e) {
      state = handlers.isAuthError?.(e) ? { status: 'auth', error: e, rows: [], filter } : { status: 'error', error: e, rows: [], filter };
    }
    if (n !== generation || pageOf(id) !== p) return;
    lists.set(id, state);
    if (shell.current() === id) paint();
  }

  /** The page showing: its filter, a line about the list, and the table. */
  function paint() {
    const p = pageOf(shell.current()), st = lists.get(shell.current());
    if (!p || !st) return;
    if (st.status === 'loading') { fill(stage, el('p', { class: 'status downloads-status' }, 'Reading the list…')); return; }
    if (st.status === 'auth') {
      fill(stage, el('div', { class: 'downloads-status' },
        el('p', {}, `This list is secured. ${st.error.message}`),
        el('button', { type: 'button', class: 'btn', onclick: () => handlers.signIn(st.error, () => read(p.id)) }, 'Sign in')));
      return;
    }
    if (st.status === 'error') {
      fill(stage, el('div', { class: 'downloads-status' },
        el('p', { class: 'status err' }, `The list couldn't be read: ${st.error.message}`),
        el('button', { type: 'button', class: 'btn', onclick: () => read(p.id) }, 'Try again')));
      return;
    }
    const countLabel = p.source.countLabel?.trim() || defaultCountLabel(p.source.kind);
    const tableHost = el('div', { class: 'downloads-table' });
    const summary = el('p', { class: 'muted downloads-summary', 'aria-live': 'polite' });
    const draw = () => {
      const shown = filterRows(st.rows, st.filter);
      const { columns, rows } = downloadTable(shown, { countLabel, locale: handlers.locale });
      summary.textContent = `${shown.length === st.rows.length ? itemCount(st.rows.length, formatNumber) : `${shown.length} of ${itemCount(st.rows.length, formatNumber)}`}${st.more ? ` (the first ${st.rows.length}; there are more)` : ''}${st.from ? `, from ${st.from}` : ''}.`;
      fill(tableHost, shown.length ? dataTable({ columns, rows, label: p.title }) : el('p', { class: 'empty' }, st.rows.length ? 'Nothing matches the filter.' : 'The list is empty.'));
      const countHead = [...tableHost.querySelectorAll('th')].find(th => th.textContent.startsWith(countLabel));
      if (countHead && (p.source.kind === 'instantApp' || p.source.kind === 'hubSite')) countHead.title = COUNT_NOTE;
    };
    fill(stage,
      el('div', { class: 'downloads-tools' },
        el('input', { type: 'search', class: 'downloads-filter', placeholder: 'Filter by name or type', 'aria-label': `Filter ${p.title}`, value: st.filter,
          oninput: e => { st.filter = e.target.value; draw(); } }),
        summary),
      tableHost,
      p.description ? el('p', { class: 'pages-foot muted' }, p.description) : null);
    draw();
  }

  return {
    /** The manifest's Downloads settings (call on every manifest; closes the window and forgets the lists). */
    set(cfg) {
      shell.close();
      shell.frame.setConfig(cfg?.width === 'full' ? 'full' : 'half', cfg?.side === 'right' ? 'right' : 'left');
      pages = cfg?.pages ?? [];
      lists.clear();
      generation++;
      fill(stage);
      shell.setItems(pages.map(p => p.id));
    },
    open: shell.open,
    close: shell.close,
    /** The results panel moved (or the map resized): place the window again, on the side left free. */
    relayout: shell.relayout,
    isOpen: shell.isOpen
  };
}
