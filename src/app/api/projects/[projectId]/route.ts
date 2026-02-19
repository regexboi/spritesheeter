import { NextResponse } from "next/server";
import { getProject, updateProject, type ProjectConfig } from "@/lib/projects";

export const runtime = "nodejs";

interface RouteParams {
  params: Promise<{ projectId: string }>;
}

interface UpdateProjectBody {
  name?: string;
  config?: Partial<ProjectConfig>;
}

export async function GET(_: Request, context: RouteParams) {
  try {
    const { projectId } = await context.params;
    const project = await getProject(projectId);
    if (!project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    return NextResponse.json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteParams) {
  try {
    const body = (await request.json()) as UpdateProjectBody;
    const { projectId } = await context.params;

    const project = await updateProject(projectId, {
      name: body.name,
      config: body.config,
    });
    return NextResponse.json({ project });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
