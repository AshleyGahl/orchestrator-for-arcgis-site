// tabStrip.js — The strip of tabs, and the one keyboard contract every strip in the app owes. Seven places draw a
// tablist: the three windows over the map (Streaming, External pages, Downloads), the Layers rail section's tabs,
// Streaming's own settings tabs, the sign-in gate, and the settings rail itself (drawn down the side or across the
// top, so all four arrows move along it). They each wrote out the same arrow-key arithmetic, so it lives here
// once, along with the button builder, whose buttons are identical but for the class, the tooltip and what's
// inside them. The three windows reach it through cardsWindow.js, the shell they share. css/app.css styles them
// (.seg-btn and the tab strips above the Streaming section).
import { el, fill } from './utils.js';

/** Which arrow keys move along a strip: across it, down it, or either way when it can be drawn both ways. */
const STEPS = {
  horizontal: { ArrowRight: 1, ArrowLeft: -1 },
  vertical: { ArrowDown: 1, ArrowUp: -1 },
  both: { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }
};

/**
 * The tab a key moves to, from the one at `i` of `n`: the ARIA tabs pattern, the arrows wrapping round, Home and
 * End to the ends. Returns null for every other key, which the caller then leaves alone — so a horizontal strip
 * leaves Up and Down to the browser, and a vertical one leaves Left and Right. `orientation` is 'horizontal'
 * (the default), 'vertical', or 'both' for a strip that wraps from one to the other, like the settings rail.
 */
export function tabKeyTarget(key, i, n, { orientation = 'horizontal' } = {}) {
  const step = STEPS[orientation] ?? STEPS.horizontal;
  const to = key in step ? i + step[key] : key === 'Home' ? 0 : key === 'End' ? n - 1 : undefined;
  return to === undefined || n < 1 ? null : (to + n) % n;
}

/**
 * Fill a long-lived tablist with one button per tab. Each `item` is { key, label, title?, children? }: `children`
 * is what goes in the button (an icon and a span, say) and defaults to a span holding `label`; `title` becomes the
 * tooltip, and is left off entirely when it isn't given. The button for `current` is the selected one and the only
 * one the Tab key reaches; with nothing current that is the first. Choosing with the keyboard moves the focus to
 * whichever button `choose` then selects, so arrowing along the strip keeps the focus on the strip.
 */
export function fillTabs(strip, items, { current, choose, className = 'seg-btn' }) {
  const keys = items.map(t => t.key);
  fill(strip, ...items.map((t, i) => el('button', {
    type: 'button', class: className, role: 'tab', 'aria-selected': String(t.key === current),
    tabindex: t.key === current || (!current && i === 0) ? 0 : -1,
    title: t.title,
    onclick: () => choose(t.key),
    onkeydown: e => {
      const to = tabKeyTarget(e.key, i, keys.length);
      if (to === null) return;
      e.preventDefault();
      choose(keys[to]);
      strip.querySelector('[aria-selected="true"]')?.focus();
    }
  }, t.children ?? el('span', {}, t.label))));
  return strip;
}
