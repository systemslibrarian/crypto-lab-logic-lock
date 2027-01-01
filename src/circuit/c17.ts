/**
 * ISCAS-85 c17 (Brglez and Fujiwara, 1985): five inputs, two outputs, six NAND
 * gates. The netlist is parsed from its .bench text, so the parser is on the
 * path every exhibit uses.
 */
import { parseBench, type Netlist } from './netlist';

export const C17_BENCH = `# c17 (ISCAS-85)
INPUT(N1)
INPUT(N2)
INPUT(N3)
INPUT(N6)
INPUT(N7)
OUTPUT(N22)
OUTPUT(N23)
N10 = NAND(N1, N3)
N11 = NAND(N3, N6)
N16 = NAND(N2, N11)
N19 = NAND(N11, N7)
N22 = NAND(N10, N16)
N23 = NAND(N16, N19)`;

export const C17: Netlist = parseBench('c17', C17_BENCH);
