import { NextResponse } from "next/server";

import {
  buildNativeEntryBootstrap,
  NATIVE_ENTRY_SCHEMA_VERSION,
} from "@/features/native-entry/native-entry-bootstrap";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function noStoreJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET() {
  try {
    return noStoreJson(await buildNativeEntryBootstrap());
  } catch {
    return noStoreJson({ schemaVersion: NATIVE_ENTRY_SCHEMA_VERSION, errorCode: "inventory_unavailable" }, 503);
  }
}
