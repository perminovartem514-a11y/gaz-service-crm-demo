/** Darken solid status fills that carry light text until contrast reaches WCAG AA.
 *  Keeps hue. Does not change stored status colors. Also titles clipped text. */
function parse(c: string) {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return null;
  const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function lum({ r, g, b }: { r: number; g: number; b: number }) {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) {
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
const SELECTOR = '.pill, .day-card, .week-card, .month-pill, .mobile-booking-card, .btn-success, .wo-footer-save-btn, .badge-pill';
function fixContrast(root: ParentNode) {
  root.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    let bg = parse(cs.backgroundColor);
    if (!fg || !bg) return;
    if (bg.a < 0.9) {
      let pb = { r: 255, g: 255, b: 255, a: 1 };
      let node: HTMLElement | null = el.parentElement;
      while (node) {
        const pc = parse(getComputedStyle(node).backgroundColor);
        if (pc && pc.a > 0.9) { pb = pc; break; }
        node = node.parentElement;
      }
      bg = { r: bg.r * bg.a + pb.r * (1 - bg.a), g: bg.g * bg.a + pb.g * (1 - bg.a), b: bg.b * bg.a + pb.b * (1 - bg.a), a: 1 };
    }
    if (ratio(fg, bg) >= 4.5) return;
    if (lum(fg) >= 0.6) {
      let { r, g, b } = bg;
      for (let i = 0; i < 24 && ratio(fg, { r, g, b }) < 4.55; i++) { r *= 0.92; g *= 0.92; b *= 0.92; }
      const next = 'rgb(' + Math.round(r) + ', ' + Math.round(g) + ', ' + Math.round(b) + ')';
      if (el.style.backgroundColor !== next) el.style.backgroundColor = next;
    } else {
      let { r, g, b } = fg;
      for (let i = 0; i < 24 && ratio({ r, g, b }, bg) < 4.55; i++) { r *= 0.9; g *= 0.9; b *= 0.9; }
      const next = 'rgb(' + Math.round(r) + ', ' + Math.round(g) + ', ' + Math.round(b) + ')';
      if (el.style.color !== next) el.style.color = next;
    }
  });
}
function titleClipped(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('.folder-tree-label, .week-card-line1, .week-card-line2, .month-pill').forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 1 && !el.getAttribute('title') && !el.closest('[title]')) {
      el.setAttribute('title', (el.textContent || '').trim());
    }
  });
}
let scheduled = false;
function run() {
  scheduled = false;
  fixContrast(document);
  titleClipped(document);
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(run);
}
export function startVisualPolish() {
  schedule();
  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', schedule);
}
