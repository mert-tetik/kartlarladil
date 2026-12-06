import { requestNativeApi } from "./http";

export async function addGamePointsAction(level: number): Promise<{ status: "success" | "error"; message?: string }> {
  try {
    const { response, data } = await requestNativeApi<{ status?: "success" | "error"; message?: string }>("/api/native-entry/rewards", {
      method: "POST",
      body: JSON.stringify({ operation: "game_points", level }),
    });
    return response.ok && data.status === "success"
      ? { status: "success" }
      : { status: "error", message: data.message ?? "game_reward_unavailable" };
  } catch {
    return { status: "error", message: "game_reward_unavailable" };
  }
}
