import { requestNativeApi } from "./http";
import type { MissionProgressSnapshot } from "@/features/missions/mission-types";

function getGameLevels(snapshot?: MissionProgressSnapshot) {
  return {
    bestMemoryLevel: snapshot?.bestMemoryLevel ?? 0,
    bestWordChallengeLevel: snapshot?.bestWordChallengeLevel ?? 0,
    bestWordMatchLevel: snapshot?.bestWordMatchLevel ?? 0,
  };
}

async function requestMissionList(snapshot?: MissionProgressSnapshot) {
  return requestNativeApi<Record<string, unknown>>("/api/native-entry/missions", {
    method: "POST",
    body: JSON.stringify({ operation: "list", gameLevels: getGameLevels(snapshot) }),
  });
}

export async function listUserMissionsAction(snapshot?: MissionProgressSnapshot) {
  try {
    const { response, data } = await requestMissionList(snapshot);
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

export async function syncMissionProgressAction(snapshot?: MissionProgressSnapshot) {
  try {
    const { response } = await requestMissionList(snapshot);
    return response.ok ? { status: "success" } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}
