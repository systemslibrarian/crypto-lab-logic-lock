# Accuracy findings (2027-01-01)

Each claim the page or README makes about a source, with the section read and
the disposition. All five sources were read from the owner's Drive copies.

| Source | Claim on the page | Section read | Finding | Disposition |
|---|---|---|---|---|
| Roy, Koushanfar, Markov, DATE 2008 (CL19018) | XOR/XNOR key gates chosen by key bit; an XNOR may be an XOR plus inverter | §4 Combinational locking | Matches | No change |
| Roy et al. | Locking is part of a scheme where each chip is activated with a key from the rights holder | Abstract, §3 | Matches | No change |
| Subramanyan, Ray, Malik, HOST 2015 (CL19016) | Algorithm 1 as listed in src/attack/satattack.ts | §II-C, Algorithm 1 | Matches; the extracted text lost the ≠ in line 3 | No change (decisions.md) |
| Subramanyan et al. | On termination the key is in the equivalence class of correct keys | Theorem after Algorithm 1 | Matches | No change |
| Subramanyan et al. | c17 is trivial to decrypt | Evaluation, benchmark selection | The paper excludes c17 as trivial; the page does not claim more | No change |
| Xie and Srivastava, CHES 2016 (EP2016-0590) | Anti-SAT block g(X ⊕ Kl1) ∧ ḡ(X ⊕ Kl2), correct when Kl1 = Kl2 | §4.1 | Matches (Fig. 4(b), g = AND) | No change |
| Xie and Srivastava | Theorem 1: at least 2ⁿ iterations when p = 1, tight | §4.2 | Matches; the lab measures exactly 2ⁿ for n = 2…5 | No change |
| Brief | EP2016-0590 is the SARLock source | — | Wrong: it is Anti-SAT | Built from EP2017-0348 instead (decisions.md) |
| Yasin, Mazumdar, Sinanoglu, Rajendran, IEEE TETC (EP2017-0348) | SARLock: O = F(I) ⊕ ((I == K) ∧ ¬(I == ks)); one wrong pattern per wrong key | §2.5, §5.1 | Matches the prose; the extracted formulas lost the negation bar | No change |
| Yasin et al. | Skew s = Pr[x = 1] − 0.5; the block's output gate has the largest ADS = 1 − 2 · 0.5ⁿ | §2.6, §3.3, eq. 10 | Matches; the lab computes skews exactly by enumeration rather than by the paper's independence propagation, and gets eq. 10's value exactly | No change |
| Yasin et al. | SARLock falls to removal because the original cone is intact | §5.1 | Matches | No change |
| Yasin et al. | SPS breaks Anti-SAT within minutes | §1 contributions | Matches | No change |
| Engels, Hoffmann, Paar, ePrint 2019/796 (EP2019-0796) | Two invasive vectors: probing the (static) key register; minimal mask modification | §VI | Matches | No change |
| Engels et al. | No scheme, with or without a key preprocessor, protects against a malicious foundry; “most likely never be secure” | Abstract, §VIII, Table III | Matches; one quotation of 10 words | No change |
| Page (exhibit 03 threat model) | “c17 has 32 inputs” | — | Wrong: c17 has 5 inputs and 32 input patterns (found during the 2027-01-01 review) | Corrected to “5 inputs (32 input patterns)” |

