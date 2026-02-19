import { NextResponse } from "next/server";
import { buildDataUrl } from "@/lib/image-utils";
import { getObjectBinaryFromR2 } from "@/lib/r2";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ projectId: string }>;
}

interface AssetDataBody {
  key?: string;
}

export async function POST(request: Request, context: RouteParams) {
  try {
    const { projectId } = await context.params;
    const body = (await request.json()) as AssetDataBody;
    const key = body.key?.trim();

    if (!key) {
      return NextResponse.json({ error: "`key` is required." }, { status: 400 });
    }

    const prefix = `projects/${projectId}/`;
    if (!key.startsWith(prefix)) {
      return NextResponse.json(
        { error: "Asset key does not belong to project." },
        { status: 400 },
      );
    }

    const object = await getObjectBinaryFromR2(key);
    if (!object) {
      return NextResponse.json({ error: "Asset not found." }, { status: 404 });
    }

    return NextResponse.json({
      dataUrl: buildDataUrl(object.contentType, object.data.toString("base64")),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
