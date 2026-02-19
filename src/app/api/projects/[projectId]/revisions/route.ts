import { NextResponse } from "next/server";
import { addProjectRevision } from "@/lib/projects";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ projectId: string }>;
}

interface SaveRevisionBody {
  dataUrl?: string;
  label?: string;
  editPrompt?: string;
}

export async function POST(request: Request, context: RouteParams) {
  try {
    const body = (await request.json()) as SaveRevisionBody;
    const { projectId } = await context.params;

    if (!body.dataUrl) {
      return NextResponse.json(
        { error: "`dataUrl` is required." },
        { status: 400 },
      );
    }

    const project = await addProjectRevision(projectId, {
      dataUrl: body.dataUrl,
      label: body.label?.trim() || "Spritesheet revision",
      editPrompt: body.editPrompt?.trim() || undefined,
    });

    return NextResponse.json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
