import type { DistributionDetailResponse } from "./distributions";

export interface TracerSearchResponse {
  matched: boolean;
  match_method: "tracking_id" | "sha256" | "none";
  computed_sha256?: string;
  query_tracking_id?: string;
  result?: DistributionDetailResponse | null;
}

