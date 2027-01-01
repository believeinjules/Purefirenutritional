/** Capsule products covered by the December 2026 registration batch. Lingual products are excluded. */
export const BIOREGULATOR_BATCH_IDS: readonly string[] = [
  "revilab-ml-01", "revilab-ml-02", "revilab-ml-03", "revilab-ml-04", "revilab-ml-05",
  "revilab-ml-06", "revilab-ml-07", "revilab-ml-08", "revilab-ml-09",
  "cerluten", "endoluten", "bonomarlot", "bonothyrk", "ventfort",
  "vesugen", "cartalax", "crystagen", "ovagen", "pinealon", "chonluten",
];

export const BIOREGULATOR_CONSULT_LINE =
  "Consult your doctor or healthcare practitioner before use and for dosage recommendations.";

export function usesBioregulatorConsult(id: string | undefined | null): boolean {
  return !!id && (id === "zhenoluten" || BIOREGULATOR_BATCH_IDS.includes(id));
}
