// Lines said aloud (session 299). A live region reads out what changes inside it once it stands, so a line drawn
// whole as it came ("Sent. Thank you.", a castle's refusal, a report sent) was read by some screen readers and
// not others. Such a line carries `data-said`; the page watches for one appearing or changing and says its words
// through one region that stands from the page's first moment (awake behind a sheet, `data-awake`).
const LINE = '[data-said]';
/** A line said again within this long is said once (a page drawing again, two lines of the same words). */
const ONCE_MS = 1_000;

/** Words said stay in the region this long, then go (session 330): the region kept its last words for good, so
 *  "Reconnecting. Your lanes keep working." stood in the page's reading order long after the server was back,
 *  for a screen reader moving through the page to find. Emptying a polite region says nothing. */
export const KEPT_MS = 10_000;

let region: HTMLElement | null = null;

/** Says words through a region: emptied first, so words said before are said again. */
export function speaker(into: { textContent: string | null }): (text: string) => void {
  let last = { text: '', at: 0 };
  let letGo: ReturnType<typeof setTimeout> | null = null;
  return (text) => {
    const now = Date.now();
    if (text === last.text && now - last.at < ONCE_MS) return;
    last = { text, at: now };
    into.textContent = '';
    if (letGo) clearTimeout(letGo);
    setTimeout(() => (into.textContent = text), 50);
    letGo = setTimeout(() => (into.textContent = ''), KEPT_MS);
  };
}

export function sayLines(): void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || region) return;
  region = document.createElement('div');
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('data-awake', '');
  region.setAttribute('data-said-aloud', '');
  region.className = 'visually-hidden';
  // Fixed at the top, out of the page's flow: placed at its end, the region's one pixel made every page a pixel
  // taller than the screen, and on GitHub's wide screens the rail's last link measured unlike the others.
  region.style.position = 'fixed';
  region.style.top = '0';
  region.style.left = '0';
  document.body.appendChild(region);
  const say = speaker(region);
  const heard = new WeakMap<Element, string>();
  new MutationObserver((records) => {
    const lines = new Set<Element>();
    for (const r of records) {
      const at = r.target.nodeType === Node.ELEMENT_NODE ? (r.target as Element) : r.target.parentElement;
      const line = at?.closest(LINE);
      if (line) lines.add(line);
      for (const added of Array.from(r.addedNodes)) {
        if (added.nodeType !== Node.ELEMENT_NODE) continue;
        const el = added as Element;
        if (el.matches(LINE)) lines.add(el);
        for (const inner of Array.from(el.querySelectorAll(LINE))) lines.add(inner);
      }
    }
    for (const line of lines) {
      const text = (line.textContent ?? '').trim();
      if (!text || heard.get(line) === text || line.closest('[inert]')) continue;
      heard.set(line, text);
      say(text);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
