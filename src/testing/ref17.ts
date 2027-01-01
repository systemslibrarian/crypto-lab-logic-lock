/**
 * TESTS ONLY. An independent model of c17 with XOR/XNOR key gates, written from
 * the brief's netlist (FACT 1) and key-gate rule (FACT 2), sharing no code with
 * src/circuit/. Inputs are bits in the order N1 N2 N3 N6 N7.
 *
 * A key gate on a wire XORs the wire with (key bit) for an XOR gate and with
 * (key bit ⊕ 1) for an XNOR gate. A stem key gate changes the value every reader
 * sees; a branch key gate (net→reader) changes it for that reader only.
 */
export interface RefLock {
  net: string;
  branch?: string;
  type: 'XOR' | 'XNOR';
}

const nand = (a: number, b: number): number => 1 - (a & b);

export function ref17(x: readonly number[], locks: readonly RefLock[], key: readonly number[]): [number, number] {
  const flip = (net: string, reader: string | null): number => {
    let f = 0;
    locks.forEach((l, i) => {
      if (l.net !== net) return;
      if (l.branch && l.branch !== reader) return;
      f ^= key[i] ^ (l.type === 'XNOR' ? 1 : 0);
    });
    return f;
  };
  const [N1, N2, N3, N6, N7] = x;
  const rd = (net: string, v: number, reader: string): number => v ^ flip(net, reader);
  const N10 = nand(rd('N1', N1, 'N10'), rd('N3', N3, 'N10'));
  const N11 = nand(rd('N3', N3, 'N11'), rd('N6', N6, 'N11'));
  const N16 = nand(rd('N2', N2, 'N16'), rd('N11', N11, 'N16'));
  const N19 = nand(rd('N11', N11, 'N19'), rd('N7', N7, 'N19'));
  const N22 = nand(rd('N10', N10, 'N22'), rd('N16', N16, 'N22'));
  const N23 = nand(rd('N16', N16, 'N23'), rd('N19', N19, 'N23'));
  // The output pins read the stems only (a branch names a gate, never a pin).
  return [N22 ^ flip('N22', 'OUT'), N23 ^ flip('N23', 'OUT')];
}

/** Row r → bits, N1 most significant. */
export const refRow = (r: number): number[] => [4, 3, 2, 1, 0].map((s) => (r >> s) & 1);
