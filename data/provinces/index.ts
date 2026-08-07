import type { Province } from "@/lib/types";
import { stungTreng } from "./stung-treng";
import { kratie } from "./kratie";
import { kampongCham } from "./kampong-cham";
import { preyVeng } from "./prey-veng";

// ---------------------------------------------------------------------------
// All four simulated provinces, in real downstream Mekong flow order:
// Stung Treng -> Kratie -> Kampong Cham -> Prey Veng.
//
// The dashboard imports THIS array so the order lives in one place. The array
// is already ordered; we also sort defensively by mekongFlowOrder so the order
// can never drift if a file is edited later.
// ---------------------------------------------------------------------------

export const provinces: Province[] = [
  stungTreng,
  kratie,
  kampongCham,
  preyVeng,
].sort((a, b) => a.mekongFlowOrder - b.mekongFlowOrder);
