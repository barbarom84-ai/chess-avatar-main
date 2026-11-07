import type { MoveClassification } from "@/lib/analysis-engine";
import type { ReviewNag } from "@/lib/review-variation-tree";

/** Map review classifications to standard PGN NAG codes. */
export function classificationToNag(
  classification: MoveClassification
): ReviewNag | undefined {
  switch (classification) {
    case "brilliant":
    case "great":
      return 3; // !!
    case "best":
    case "excellent":
      return 1; // !
    case "good":
      return undefined;
    case "inaccuracy":
      return 6; // ?!
    case "mistake":
      return 2; // ?
    case "blunder":
    case "miss":
      return 4; // ??
    default:
      return undefined;
  }
}
