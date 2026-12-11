import { requestNativeApi } from "./http";

export async function updateThemeAction(themeId: string) {
  try {
    const { response, data } = await requestNativeApi<{ errorCode?: string }>("/api/native-entry/profile", {
      method: "POST",
      body: JSON.stringify({ field: "theme", value: themeId }),
    });
    return response.ok ? { status: "success" as const, message: "" } : { status: "error" as const, message: data.errorCode ?? "Unable to save theme." };
  } catch {
    return { status: "error" as const, message: "Unable to reach the FoxiesDeck service." };
  }
}
