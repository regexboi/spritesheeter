import { NextResponse } from "next/server";
import { setProjectReference } from "@/lib/projects";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ projectId: string }>;
}

interface SaveReferenceBody {
  dataUrl?: string;
  label?: string;
}

export async function POST(request: Request, context: RouteParams) {
  try {
    const body = (await request.json()) as SaveReferenceBody;
    const { projectId } = await context.params;

    if (!body.dataUrl) {
      return NextResponse.json(
        { error: "`dataUrl` is required." },
        { status: 400 },
      );
    }

    const project = await setProjectReference(projectId, {
      dataUrl: body.dataUrl,
      label: body.label?.trim() || "Reference image",
    });
    return NextResponse.json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
