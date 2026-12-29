/* NCBI translation tables (https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi)
   limited to the codes HyPhy 2.5.57 supports. Codon order is T, C, A, G. */
export interface GeneticCode { id: number; hyphy: string; name: string; aa: string }
export const CODES: GeneticCode[] = [
  { id: 1, hyphy: "Universal", name: "Standard (most nuclear genes)", aa: "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 2, hyphy: "Vertebrate-mtDNA", name: "Vertebrate mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSS**VVVVAAAADDEEGGGG" },
  { id: 3, hyphy: "Yeast-mtDNA", name: "Yeast mitochondrial", aa: "FFLLSSSSYY**CCWWTTTTPPPPHHQQRRRRIIMMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 4, hyphy: "Mold-Protozoan-mtDNA", name: "Mold, protozoan and coelenterate mitochondrial; Mycoplasma", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 5, hyphy: "Invertebrate-mtDNA", name: "Invertebrate mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSSSVVVVAAAADDEEGGGG" },
  { id: 6, hyphy: "Ciliate-Nuclear", name: "Ciliate nuclear", aa: "FFLLSSSSYYQQCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 9, hyphy: "Echinoderm-mtDNA", name: "Echinoderm and flatworm mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG" },
  { id: 10, hyphy: "Euplotid-Nuclear", name: "Euplotid nuclear", aa: "FFLLSSSSYY**CCCWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 12, hyphy: "Alt-Yeast-Nuclear", name: "Alternative yeast nuclear", aa: "FFLLSSSSYY**CC*WLLLSPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 13, hyphy: "Ascidian-mtDNA", name: "Ascidian mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSGGVVVVAAAADDEEGGGG" },
  { id: 14, hyphy: "Flatworm-mtDNA", name: "Alternative flatworm mitochondrial", aa: "FFLLSSSSYYY*CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG" },
  { id: 15, hyphy: "Blepharisma-Nuclear", name: "Blepharisma nuclear", aa: "FFLLSSSSYY*QCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 16, hyphy: "Chlorophycean-mtDNA", name: "Chlorophycean mitochondrial", aa: "FFLLSSSSYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 21, hyphy: "Trematode-mtDNA", name: "Trematode mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNNKSSSSVVVVAAAADDEEGGGG" },
  { id: 22, hyphy: "Scenedesmus-obliquus-mtDNA", name: "Scenedesmus obliquus mitochondrial", aa: "FFLLSS*SYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 23, hyphy: "Thraustochytrium-mtDNA", name: "Thraustochytrium mitochondrial", aa: "FF*LSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 24, hyphy: "Pterobranchia-mtDNA", name: "Pterobranchia mitochondrial", aa: "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSSKVVVVAAAADDEEGGGG" },
  { id: 25, hyphy: "SR1-and-Gracilibacteria", name: "SR1 and Gracilibacteria", aa: "FFLLSSSSYY**CCGWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 26, hyphy: "Pachysolen-Nuclear", name: "Pachysolen nuclear", aa: "FFLLSSSSYY**CC*WLLLAPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 29, hyphy: "Mesodinium-Nuclear", name: "Mesodinium nuclear", aa: "FFLLSSSSYYYYCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 30, hyphy: "Peritrich-Nuclear", name: "Peritrich nuclear", aa: "FFLLSSSSYYEECC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG" },
  { id: 33, hyphy: "Cephalodiscidae-mtDNA", name: "Cephalodiscidae mitochondrial", aa: "FFLLSSSSYYY*CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSSKVVVVAAAADDEEGGGG" },
];
export const getCode = (id: number): GeneticCode => CODES.find((c) => c.id === id) ?? CODES[0];

const ORDER = "TCAG";
/** One letter for a codon: an amino acid, "*" for stop, "-" for a gap, "X" when unclear. */
export function translateCodon(codon: string, code: GeneticCode): string {
  if (codon === "---") return "-";
  const a = ORDER.indexOf(codon[0]), b = ORDER.indexOf(codon[1]), c = ORDER.indexOf(codon[2]);
  return a < 0 || b < 0 || c < 0 ? "X" : code.aa[a * 16 + b * 4 + c];
}
export const splitCodons = (dna: string): string[] => dna.match(/.{1,3}/g) ?? [];
export const translate = (dna: string, code: GeneticCode): string =>
  splitCodons(dna).map((c) => (c.length === 3 ? translateCodon(c, code) : "")).join("");
