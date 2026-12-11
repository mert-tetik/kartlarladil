import type { ReviewSubmissionResult } from "@/features/reviews/actions";
import { requestNativeApi } from "./http";

export async function submitReviewAction(rating: number, comment: string): Promise<ReviewSubmissionResult> {
  try {
    const { response, data } = await requestNativeApi<ReviewSubmissionResult>("/api/native-entry/rewards", {
      method: "POST",
      body: JSON.stringify({ operation: "review", rating, comment }),
    });
    return response.ok ? data : { status: "error", message: "unknown" };
  } catch {
    return { status: "error", message: "unknown" };
  }
}
