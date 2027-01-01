/**
 * c17 drawn as gates, with each key gate drawn on the wire it locks. Key gates
 * are marked by SHAPE and TEXT (a rounded box labelled “K3 XOR”), never colour
 * alone. The drawing is computed from the placements: nothing here is a picture
 * of a fixed layout with labels pasted on.
 */
import type { KeyGateSpec } from '../circuit/lock';

const NS = 'http://www.w3.org/2000/svg';
const POS: Record<string, [number, number]> = {
  N1: [40, 40], N2: [40, 110], N3: [40, 180], N6: [40, 250], N7: [40, 320],
  N10: [200, 80], N11: [200, 215], N16: [420, 150], N19: [420, 285], N22: [640, 115], N23: [640, 250],
};
const READS: Record<string, [string, string]> = {
  N10: ['N1', 'N3'], N11: ['N3', 'N6'], N16: ['N2', 'N11'], N19: ['N11', 'N7'], N22: ['N10', 'N16'], N23: ['N16', 'N19'],
};
const GW = 74;
const GH = 44;
const isInput = (n: string): boolean => ['N1', 'N2', 'N3', 'N6', 'N7'].includes(n);

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The point a net leaves from. */
const outPoint = (n: string): [number, number] => (isInput(n) ? [POS[n][0] + 22, POS[n][1]] : [POS[n][0] + GW, POS[n][1]]);
/** Input pin p of gate g. */
const inPoint = (g: string, p: number): [number, number] => [POS[g][0], POS[g][1] - 11 + 22 * p];

export function c17Diagram(specs: readonly KeyGateSpec[], label: string): SVGSVGElement {
  const svg = el('svg', { viewBox: '0 0 860 360', class: 'circuit', role: 'img', 'aria-label': label });
  const wires = el('g', { class: 'wires' });
  const gates = el('g', { class: 'gates' });
  const keys = el('g', { class: 'keygates' });
  svg.append(wires, gates, keys);
  const stemCount = new Map<string, number>();
  const branchCount = new Map<string, number>();
  const marker = (x: number, y: number, i: number, s: KeyGateSpec): void => {
    const g = el('g', { class: `keygate keygate-${s.bit ? 'xnor' : 'xor'}`, 'data-key': i });
    g.append(
      el('rect', { x: x - 27, y: y - 13, width: 54, height: 26, rx: 9 }),
      el('text', { x, y: y - 1.5, 'text-anchor': 'middle', class: 'kg-name' }, `K${i}`),
      el('text', { x, y: y + 9.5, 'text-anchor': 'middle', class: 'kg-type' }, s.bit ? 'XNOR' : 'XOR'),
    );
    keys.append(g);
  };
  // Wires: driver → each reader pin, as an elbow.
  for (const [g, [a, b]] of Object.entries(READS)) {
    [a, b].forEach((src, p) => {
      const [x1, y1] = outPoint(src);
      const [x2, y2] = inPoint(g, p);
      const mx = x2 - 92;
      wires.append(el('polyline', { points: `${x1},${y1} ${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: 'wire' }));
    });
  }
  for (const o of ['N22', 'N23']) {
    const [x1, y1] = outPoint(o);
    wires.append(el('line', { x1, y1, x2: 812, y2: y1, class: 'wire' }));
    wires.append(el('text', { x: 818, y: y1 + 4, 'text-anchor': 'start', class: 'pin-label' }, o));
  }
  for (const n of ['N1', 'N2', 'N3', 'N6', 'N7']) {
    const [x, y] = POS[n];
    gates.append(el('circle', { cx: x + 14, cy: y, r: 7, class: 'pin' }), el('text', { x: x - 4, y: y + 4, 'text-anchor': 'end', class: 'pin-label' }, n));
  }
  for (const g of Object.keys(READS)) {
    const [x, y] = POS[g];
    gates.append(
      el('rect', { x, y: y - GH / 2, width: GW, height: GH, rx: 6, class: 'gate' }),
      el('text', { x: x + GW / 2, y: y - 3, 'text-anchor': 'middle', class: 'gate-name' }, g),
      el('text', { x: x + GW / 2, y: y + 12, 'text-anchor': 'middle', class: 'gate-type' }, 'NAND'),
    );
  }
  specs.forEach((s, i) => {
    if (s.branch) {
      const p = READS[s.branch].indexOf(s.net);
      const [x2, y2] = inPoint(s.branch, p);
      const k = branchCount.get(`${s.net}>${s.branch}`) ?? 0;
      branchCount.set(`${s.net}>${s.branch}`, k + 1);
      marker(x2 - 46 - 58 * k, y2, i, s);
    } else {
      const [x1, y1] = outPoint(s.net);
      const k = stemCount.get(s.net) ?? 0;
      stemCount.set(s.net, k + 1);
      const out = s.net === 'N22' || s.net === 'N23';
      marker(x1 + (out ? 40 : 30) + 58 * k, y1, i, s);
    }
  });
  return svg;
}
