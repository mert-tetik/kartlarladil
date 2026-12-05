import { requestNativeApi } from "./http";

export async function listUserMissionsAction() {
  try {
    const { response, data } = await requestNativeApi<Record<string, unknown>>("/api/native-entry/missions");
    if (!response.ok) return { status: "error", missions: [], message: "Unable to load missions." };
    return { status: "success", missions: Array.isArray(data.missions) ? data.missions : [] };
  } catch {
    return { status: "error", missions: [], message: "Unable to load missions." };
  }
}

export async function claimMissionRewardAction(missionId: string) {
  const { response, data } = await requestNativeApi<Record<string, unknown>>("/api/native-entry/missions", {
    method: "POST",
    body: JSON.stringify({ missionId }),
  });
  return response.ok ? data : { status: "error", message: "Unable to claim mission reward." };
}

export async function syncMissionProgressAction() {
  return { status: "success" };
}
