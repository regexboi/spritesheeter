"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { MaskPainter } from "@/components/MaskPainter";
import { GEMINI_IMAGE_MODEL_OPTIONS } from "@/lib/image-models";

type SourceMode = "upload" | "generate";
type SplitOrder = "row-major" | "column-major";
type AppScreen = "home" | "new-project" | "open-project" | "workflow";

interface SplitFrame {
  index: number;
  row: number;
  column: number;
  dataUrl: string;
}

interface ApiError {
  error?: string;
}

interface ProjectConfig {
  imageModel: string;
  rows: number;
  columns: number;
  frameWidth: number;
  frameHeight: number;
  fps: number;
  loopCount: number;
  characterPrompt: string;
  animationPrompt: string;
  styleNotes: string;
}

interface ProjectAsset {
  id: string;
  key: string;
  mimeType: string;
  createdAt: string;
  label: string;
  url: string;
}

interface ProjectRevision extends ProjectAsset {
  editPrompt?: string;
}

interface ProjectRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  config: ProjectConfig;
  referenceImage: ProjectAsset | null;
  spritesheetRevisions: ProjectRevision[];
  gifs: ProjectAsset[];
}

interface ProjectSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  revisionCount: number;
}

const WORKFLOW_STEPS = [
  "1. Project Config",
  "2. Character",
  "3. Generate",
  "4. Edit Revisions",
  "5. Split + GIF",
];

const DEFAULT_CONFIG: ProjectConfig = {
  imageModel: "gemini-2.5-flash-image",
  rows: 2,
  columns: 4,
  frameWidth: 256,
  frameHeight: 256,
  fps: 12,
  loopCount: 0,
  characterPrompt:
    "A nimble cyberpunk fox rogue with neon trim and a short scarf",
  animationPrompt:
    "8-frame side-view run cycle with strong anticipation and readable contact poses",
  styleNotes: "2D game art, clean outlines, medium detail, transparent background",
};

async function fileToDataUrl(file: File): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }

      reject(new Error("Unable to read file."));
    };
    reader.onerror = () => reject(new Error("Unable to read file."));
    reader.readAsDataURL(file);
  });
}

async function requestJson<TResponse>(
  path: string,
  init?: {
    method?: "GET" | "POST" | "PATCH";
    payload?: unknown;
  },
): Promise<TResponse> {
  const response = await fetch(path, {
    method: init?.method ?? "GET",
    headers: init?.payload
      ? {
          "Content-Type": "application/json",
        }
      : undefined,
    body: init?.payload ? JSON.stringify(init.payload) : undefined,
  });

  const json = (await response.json()) as TResponse & ApiError;
  if (!response.ok) {
    throw new Error(json.error ?? `Request failed (${response.status})`);
  }

  return json;
}

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

export default function Home() {
  const [screen, setScreen] = useState<AppScreen>("home");
  const [workflowStep, setWorkflowStep] = useState(0);

  const [projectNameInput, setProjectNameInput] = useState("");
  const [availableProjects, setAvailableProjects] = useState<ProjectSummary[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);

  const [sourceMode, setSourceMode] = useState<SourceMode>("upload");
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<string | null>(null);

  const [imageModel, setImageModel] = useState(DEFAULT_CONFIG.imageModel);
  const [characterPrompt, setCharacterPrompt] = useState(DEFAULT_CONFIG.characterPrompt);
  const [animationPrompt, setAnimationPrompt] = useState(DEFAULT_CONFIG.animationPrompt);
  const [styleNotes, setStyleNotes] = useState(DEFAULT_CONFIG.styleNotes);
  const [rows, setRows] = useState(DEFAULT_CONFIG.rows);
  const [columns, setColumns] = useState(DEFAULT_CONFIG.columns);
  const [frameWidth, setFrameWidth] = useState(DEFAULT_CONFIG.frameWidth);
  const [frameHeight, setFrameHeight] = useState(DEFAULT_CONFIG.frameHeight);
  const [fps, setFps] = useState(DEFAULT_CONFIG.fps);
  const [loopCount, setLoopCount] = useState(DEFAULT_CONFIG.loopCount);

  const [selectedRevisionIndex, setSelectedRevisionIndex] = useState(-1);
  const [spritesheetDataUrl, setSpritesheetDataUrl] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState(
    "Increase motion smear on the hands and add subtle cloth flutter",
  );
  const [useMask, setUseMask] = useState(false);
  const [maskDataUrl, setMaskDataUrl] = useState<string | null>(null);

  const [splitOrder, setSplitOrder] = useState<SplitOrder>("row-major");
  const [frames, setFrames] = useState<SplitFrame[]>([]);
  const [gifDataUrl, setGifDataUrl] = useState<string | null>(null);

  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentRevision = useMemo(() => {
    if (!activeProject) {
      return null;
    }

    if (
      selectedRevisionIndex < 0 ||
      selectedRevisionIndex >= activeProject.spritesheetRevisions.length
    ) {
      return null;
    }

    return activeProject.spritesheetRevisions[selectedRevisionIndex];
  }, [activeProject, selectedRevisionIndex]);

  const currentSpritesheetPreviewUrl = spritesheetDataUrl ?? currentRevision?.url ?? null;
  const currentReferencePreviewUrl =
    referenceImageDataUrl ?? activeProject?.referenceImage?.url ?? null;

  const withBusyState = async (label: string, task: () => Promise<void>) => {
    setBusyLabel(label);
    setErrorMessage(null);
    try {
      await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setErrorMessage(message);
    } finally {
      setBusyLabel(null);
    }
  };

  const applyProjectState = (project: ProjectRecord, focusLatestRevision: boolean) => {
    setActiveProject(project);
    setImageModel(project.config.imageModel);
    setCharacterPrompt(project.config.characterPrompt);
    setAnimationPrompt(project.config.animationPrompt);
    setStyleNotes(project.config.styleNotes);
    setRows(project.config.rows);
    setColumns(project.config.columns);
    setFrameWidth(project.config.frameWidth);
    setFrameHeight(project.config.frameHeight);
    setFps(project.config.fps);
    setLoopCount(project.config.loopCount);

    if (focusLatestRevision && project.spritesheetRevisions.length > 0) {
      setSelectedRevisionIndex(project.spritesheetRevisions.length - 1);
    } else if (project.spritesheetRevisions.length === 0) {
      setSelectedRevisionIndex(-1);
    } else {
      setSelectedRevisionIndex((previous) =>
        Math.min(previous, project.spritesheetRevisions.length - 1),
      );
    }

    setReferenceImageDataUrl(null);
    setSpritesheetDataUrl(null);
    setFrames([]);
    setGifDataUrl(project.gifs.at(-1)?.url ?? null);
    setUseMask(false);
    setMaskDataUrl(null);
  };

  const persistProjectConfig = async (): Promise<ProjectRecord> => {
    if (!activeProject) {
      throw new Error("No project selected.");
    }

    const response = await requestJson<{ project: ProjectRecord }>(
      `/api/projects/${activeProject.id}`,
      {
        method: "PATCH",
        payload: {
          config: {
            imageModel,
            rows,
            columns,
            frameWidth,
            frameHeight,
            fps,
            loopCount,
            characterPrompt,
            animationPrompt,
            styleNotes,
          },
        },
      },
    );

    setActiveProject(response.project);
    return response.project;
  };

  const ensureReferenceDataUrl = async (): Promise<string | null> => {
    if (referenceImageDataUrl) {
      return referenceImageDataUrl;
    }

    const referenceKey = activeProject?.referenceImage?.key;
    if (!referenceKey || !activeProject) {
      return null;
    }

    const response = await requestJson<{ dataUrl: string }>(
      `/api/projects/${activeProject.id}/asset-data`,
      {
        method: "POST",
        payload: { key: referenceKey },
      },
    );

    const dataUrl = response.dataUrl;
    setReferenceImageDataUrl(dataUrl);
    return dataUrl;
  };

  const ensureCurrentSpritesheetDataUrl = async (): Promise<string | null> => {
    if (spritesheetDataUrl) {
      return spritesheetDataUrl;
    }

    const revisionKey = currentRevision?.key;
    if (!revisionKey || !activeProject) {
      return null;
    }

    const response = await requestJson<{ dataUrl: string }>(
      `/api/projects/${activeProject.id}/asset-data`,
      {
        method: "POST",
        payload: { key: revisionKey },
      },
    );

    const dataUrl = response.dataUrl;
    setSpritesheetDataUrl(dataUrl);
    return dataUrl;
  };

  const saveReferenceAsset = async (dataUrl: string, label: string) => {
    if (!activeProject) {
      throw new Error("No project selected.");
    }

    const response = await requestJson<{ project: ProjectRecord }>(
      `/api/projects/${activeProject.id}/reference`,
      {
        method: "POST",
        payload: {
          dataUrl,
          label,
        },
      },
    );

    setActiveProject(response.project);
    setReferenceImageDataUrl(dataUrl);
    setFrames([]);
    setGifDataUrl(response.project.gifs.at(-1)?.url ?? null);
  };

  const saveSpritesheetRevision = async (
    dataUrl: string,
    label: string,
    nextEditPrompt?: string,
  ) => {
    if (!activeProject) {
      throw new Error("No project selected.");
    }

    const response = await requestJson<{ project: ProjectRecord }>(
      `/api/projects/${activeProject.id}/revisions`,
      {
        method: "POST",
        payload: {
          dataUrl,
          label,
          editPrompt: nextEditPrompt,
        },
      },
    );

    setActiveProject(response.project);
    setSelectedRevisionIndex(response.project.spritesheetRevisions.length - 1);
    setSpritesheetDataUrl(dataUrl);
    setFrames([]);
    setGifDataUrl(response.project.gifs.at(-1)?.url ?? null);
  };

  const saveGifAsset = async (dataUrl: string) => {
    if (!activeProject) {
      throw new Error("No project selected.");
    }

    const response = await requestJson<{ project: ProjectRecord }>(
      `/api/projects/${activeProject.id}/gif`,
      {
        method: "POST",
        payload: {
          dataUrl,
          label: `GIF preview ${new Date().toLocaleString()}`,
        },
      },
    );

    setActiveProject(response.project);
  };

  const refreshProjects = async () => {
    const response = await requestJson<{ projects: ProjectSummary[] }>("/api/projects");
    setAvailableProjects(response.projects);
  };

  const createProjectAndOpen = async () => {
    const name = projectNameInput.trim();
    if (!name) {
      setErrorMessage("Project name is required.");
      return;
    }

    await withBusyState("Creating project...", async () => {
      const response = await requestJson<{ project: ProjectRecord }>("/api/projects", {
        method: "POST",
        payload: {
          name,
        },
      });

      applyProjectState(response.project, true);
      setScreen("workflow");
      setWorkflowStep(0);
    });
  };

  const openProject = async (projectId: string) => {
    await withBusyState("Opening project...", async () => {
      const response = await requestJson<{ project: ProjectRecord }>(
        `/api/projects/${projectId}`,
      );

      applyProjectState(response.project, true);
      setScreen("workflow");
      setWorkflowStep(0);
    });
  };

  const goToOpenProjectScreen = async () => {
    await withBusyState("Loading projects...", async () => {
      await refreshProjects();
      setScreen("open-project");
    });
  };

  const onReferenceFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !activeProject) {
      return;
    }

    await withBusyState("Uploading reference image...", async () => {
      const dataUrl = await fileToDataUrl(file);
      await saveReferenceAsset(dataUrl, `Uploaded reference: ${file.name}`);
    });
  };

  const generateCharacter = async () => {
    if (!activeProject) {
      return;
    }

    await withBusyState("Generating character...", async () => {
      await persistProjectConfig();

      const result = await requestJson<{ imageDataUrl: string }>(
        "/api/gemini/character",
        {
          method: "POST",
          payload: {
            prompt: characterPrompt,
            model: imageModel,
          },
        },
      );

      await saveReferenceAsset(result.imageDataUrl, "Generated reference character");
      setSourceMode("generate");
    });
  };

  const runBackgroundRemoval = async () => {
    if (!activeProject) {
      return;
    }

    await withBusyState("Removing background...", async () => {
      const imageDataUrl = await ensureReferenceDataUrl();
      if (!imageDataUrl) {
        throw new Error("Upload or generate a reference image first.");
      }

      const result = await requestJson<{ imageDataUrl: string }>(
        "/api/gemini/background-remove",
        {
          method: "POST",
          payload: {
            imageDataUrl,
            model: imageModel,
          },
        },
      );

      await saveReferenceAsset(result.imageDataUrl, "Background removed reference");
    });
  };

  const generateSpritesheet = async () => {
    if (!activeProject) {
      return;
    }

    await withBusyState("Generating spritesheet...", async () => {
      await persistProjectConfig();

      const referenceImageData = await ensureReferenceDataUrl();
      if (!referenceImageData) {
        throw new Error("Create or upload a reference character first.");
      }

      const result = await requestJson<{ imageDataUrl: string }>(
        "/api/gemini/spritesheet",
        {
          method: "POST",
          payload: {
            referenceImageDataUrl: referenceImageData,
            animationPrompt,
            styleNotes,
            model: imageModel,
            rows,
            columns,
            frameWidth,
            frameHeight,
          },
        },
      );

      await saveSpritesheetRevision(result.imageDataUrl, "Initial spritesheet generation");
      setWorkflowStep(3);
    });
  };

  const applyEdit = async () => {
    if (!activeProject) {
      return;
    }

    await withBusyState("Applying edit...", async () => {
      await persistProjectConfig();

      const sourceDataUrl = await ensureCurrentSpritesheetDataUrl();
      if (!sourceDataUrl) {
        throw new Error("Generate a spritesheet first.");
      }

      const result = await requestJson<{ imageDataUrl: string }>("/api/gemini/edit", {
        method: "POST",
        payload: {
          spritesheetDataUrl: sourceDataUrl,
          editPrompt,
          maskDataUrl: useMask ? maskDataUrl : null,
          model: imageModel,
          rows,
          columns,
          frameWidth,
          frameHeight,
        },
      });

      const nextIndex = (activeProject.spritesheetRevisions.length ?? 0) + 1;
      await saveSpritesheetRevision(
        result.imageDataUrl,
        `Revision ${nextIndex}`,
        editPrompt,
      );
      setUseMask(false);
      setMaskDataUrl(null);
    });
  };

  const selectRevision = (index: number) => {
    if (!activeProject) {
      return;
    }

    if (index < 0 || index >= activeProject.spritesheetRevisions.length) {
      return;
    }

    setSelectedRevisionIndex(index);
    setSpritesheetDataUrl(null);
    setFrames([]);
    setGifDataUrl(activeProject.gifs.at(-1)?.url ?? null);
  };

  const splitFramesFromSheet = async () => {
    await withBusyState("Splitting spritesheet...", async () => {
      const spritesheetSource = await ensureCurrentSpritesheetDataUrl();
      if (!spritesheetSource) {
        throw new Error("No spritesheet revision selected.");
      }

      const result = await requestJson<{ frames: SplitFrame[] }>(
        "/api/spritesheet/split",
        {
          method: "POST",
          payload: {
            spritesheetDataUrl: spritesheetSource,
            rows,
            columns,
            frameWidth,
            frameHeight,
            order: splitOrder,
          },
        },
      );

      setFrames(result.frames);
      setGifDataUrl(null);
    });
  };

  const generateGifPreview = async () => {
    if (frames.length < 2) {
      setErrorMessage("Split at least 2 frames first.");
      return;
    }

    await withBusyState("Rendering GIF preview...", async () => {
      await persistProjectConfig();

      const result = await requestJson<{ gifDataUrl: string }>("/api/spritesheet/gif", {
        method: "POST",
        payload: {
          framesDataUrls: frames.map((frame) => frame.dataUrl),
          fps,
          loopCount,
        },
      });

      setGifDataUrl(result.gifDataUrl);
      await saveGifAsset(result.gifDataUrl);
    });
  };

  const hasReference = Boolean(currentReferencePreviewUrl);
  const hasRevisions = Boolean(activeProject && activeProject.spritesheetRevisions.length > 0);

  return (
    <div className="min-h-screen bg-page-pattern text-zinc-100">
      {busyLabel && (
        <div className="loading-overlay" role="status" aria-live="polite">
          <div className="loading-card">
            <div className="loading-spinner" />
            <p className="loading-title">Working...</p>
            <p className="loading-subtitle">{busyLabel}</p>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8 rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-fuchsia-200">
            Gemini + Next.js + Cloudflare R2
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Spritesheeter
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-200">
            Project-based spritesheet generation with stored revisions, workflow screens,
            and R2-backed image persistence.
          </p>
        </header>

        {errorMessage && (
          <div className="mb-4 rounded-2xl border border-red-200/30 bg-red-500/20 px-4 py-3 text-sm text-red-100">
            {errorMessage}
          </div>
        )}

        {screen === "home" && (
          <main className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-2xl">
            <h2 className="text-2xl font-semibold">Choose a workflow</h2>
            <p className="text-sm text-zinc-300">
              Start with a new project name or open an existing project from R2.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                className="rounded-2xl border border-fuchsia-300/70 bg-fuchsia-200/30 px-5 py-5 text-left transition hover:bg-fuchsia-200/40"
                onClick={() => {
                  setProjectNameInput("");
                  setScreen("new-project");
                  setErrorMessage(null);
                }}
                disabled={busyLabel !== null}
              >
                <p className="text-lg font-semibold">Start New Project</p>
                <p className="mt-1 text-sm text-zinc-100/90">
                  Create a fresh project ID and store all generated assets under it.
                </p>
              </button>

              <button
                type="button"
                className="rounded-2xl border border-white/20 bg-white/10 px-5 py-5 text-left transition hover:bg-white/15"
                onClick={goToOpenProjectScreen}
                disabled={busyLabel !== null}
              >
                <p className="text-lg font-semibold">Open Existing Project</p>
                <p className="mt-1 text-sm text-zinc-200/90">
                  Load a previous project and continue editing its stored revisions.
                </p>
              </button>
            </div>

            {activeProject && (
              <div className="rounded-2xl border border-white/20 bg-black/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-fuchsia-200/80">
                  Last opened project
                </p>
                <p className="mt-2 text-base font-semibold text-white">{activeProject.name}</p>
                <p className="text-xs text-zinc-300">ID: {activeProject.id}</p>
                <button
                  type="button"
                  className="mt-3 rounded-xl bg-white/20 px-4 py-2 text-sm"
                  onClick={() => setScreen("workflow")}
                  disabled={busyLabel !== null}
                >
                  Resume Project
                </button>
              </div>
            )}
          </main>
        )}

        {screen === "new-project" && (
          <main className="mx-auto max-w-2xl space-y-6 rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-2xl">
            <h2 className="text-2xl font-semibold">Create New Project</h2>
            <label className="space-y-2 text-sm">
              <span className="text-zinc-200">Project Name</span>
              <input
                type="text"
                value={projectNameInput}
                onChange={(event) => setProjectNameInput(event.target.value)}
                placeholder="Example: Fox Run Cycle v2"
                className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
              />
            </label>

            <div className="flex gap-3">
              <button
                type="button"
                className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950"
                onClick={createProjectAndOpen}
                disabled={busyLabel !== null}
              >
                Create Project
              </button>
              <button
                type="button"
                className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                onClick={() => setScreen("home")}
                disabled={busyLabel !== null}
              >
                Back
              </button>
            </div>
          </main>
        )}

        {screen === "open-project" && (
          <main className="mx-auto max-w-4xl space-y-6 rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl font-semibold">Open Existing Project</h2>
              <button
                type="button"
                className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                onClick={() =>
                  withBusyState("Refreshing project list...", async () => {
                    await refreshProjects();
                  })
                }
                disabled={busyLabel !== null}
              >
                Refresh
              </button>
            </div>

            {availableProjects.length === 0 ? (
              <p className="rounded-2xl border border-white/20 bg-black/20 px-4 py-3 text-sm text-zinc-300">
                No projects found yet.
              </p>
            ) : (
              <div className="grid gap-3">
                {availableProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className="rounded-2xl border border-white/20 bg-black/20 px-4 py-4 text-left transition hover:bg-black/30"
                    onClick={() => openProject(project.id)}
                    disabled={busyLabel !== null}
                  >
                    <p className="text-base font-semibold text-white">{project.name}</p>
                    <p className="mt-1 text-xs text-zinc-300">ID: {project.id}</p>
                    <p className="text-xs text-zinc-400">
                      Updated: {formatTimestamp(project.updatedAt)}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Revisions: {project.revisionCount}
                    </p>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              className="rounded-xl bg-white/20 px-4 py-2 text-sm"
              onClick={() => setScreen("home")}
              disabled={busyLabel !== null}
            >
              Back
            </button>
          </main>
        )}

        {screen === "workflow" && activeProject && (
          <main className="space-y-6">
            <section className="rounded-3xl border border-white/20 bg-white/10 p-5 backdrop-blur-2xl sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                    Active Project
                  </p>
                  <h2 className="text-2xl font-semibold text-white">{activeProject.name}</h2>
                  <p className="text-xs text-zinc-300">ID: {activeProject.id}</p>
                </div>

                <button
                  type="button"
                  className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                  onClick={() => setScreen("home")}
                  disabled={busyLabel !== null}
                >
                  Back to Home
                </button>
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {WORKFLOW_STEPS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  className={`rounded-2xl border px-4 py-3 text-left text-sm backdrop-blur-xl transition ${
                    workflowStep === index
                      ? "border-fuchsia-300 bg-fuchsia-200/30 text-white"
                      : "border-white/20 bg-white/10 hover:bg-white/15"
                  }`}
                  onClick={() => setWorkflowStep(index)}
                  disabled={busyLabel !== null}
                >
                  {label}
                </button>
              ))}
            </section>

            <section className="space-y-6 rounded-3xl border border-white/20 bg-white/10 p-5 backdrop-blur-2xl sm:p-6">
              {workflowStep === 1 && (
                <div className="space-y-5">
                  <h3 className="text-2xl font-semibold">Character Source</h3>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      className={`rounded-xl border px-3 py-2 text-sm ${
                        sourceMode === "upload"
                          ? "border-fuchsia-300 bg-fuchsia-200/30"
                          : "border-white/20 bg-white/10"
                      }`}
                      onClick={() => setSourceMode("upload")}
                    >
                      Upload Character
                    </button>
                    <button
                      type="button"
                      className={`rounded-xl border px-3 py-2 text-sm ${
                        sourceMode === "generate"
                          ? "border-fuchsia-300 bg-fuchsia-200/30"
                          : "border-white/20 bg-white/10"
                      }`}
                      onClick={() => setSourceMode("generate")}
                    >
                      Generate Character
                    </button>
                  </div>

                  {sourceMode === "upload" ? (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <label className="block text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        Character Image
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={onReferenceFileSelected}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-fuchsia-300 file:px-3 file:py-1 file:text-fuchsia-950"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <label className="block text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        Character Prompt
                      </label>
                      <textarea
                        value={characterPrompt}
                        onChange={(event) => setCharacterPrompt(event.target.value)}
                        rows={4}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950"
                        onClick={generateCharacter}
                        disabled={busyLabel !== null}
                      >
                        Generate Character
                      </button>
                    </div>
                  )}

                  {hasReference && (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        Current Reference
                      </p>
                      <div className="preview-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={currentReferencePreviewUrl ?? ""}
                          alt="Reference character"
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <button
                        type="button"
                        className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                        onClick={runBackgroundRemoval}
                        disabled={busyLabel !== null}
                      >
                        Remove Background
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950 disabled:opacity-40"
                      onClick={() => setWorkflowStep(2)}
                      disabled={!hasReference || busyLabel !== null}
                    >
                      Continue to Generate
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                      onClick={() => setWorkflowStep(0)}
                      disabled={busyLabel !== null}
                    >
                      Back
                    </button>
                  </div>
                </div>
              )}

              {workflowStep === 0 && (
                <div className="space-y-5">
                  <h3 className="text-2xl font-semibold">Project Config</h3>

                  <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Image Model</span>
                      <select
                        value={imageModel}
                        onChange={(event) => setImageModel(event.target.value)}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      >
                        {GEMINI_IMAGE_MODEL_OPTIONS.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Rows</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={rows}
                        onChange={(event) => setRows(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Columns</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={columns}
                        onChange={(event) => setColumns(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Frame Width</span>
                      <input
                        type="number"
                        min={32}
                        max={1024}
                        step={16}
                        value={frameWidth}
                        onChange={(event) => setFrameWidth(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Frame Height</span>
                      <input
                        type="number"
                        min={32}
                        max={1024}
                        step={16}
                        value={frameHeight}
                        onChange={(event) => setFrameHeight(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">FPS</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={fps}
                        onChange={(event) => setFps(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Loop Count (0 = infinite)</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={loopCount}
                        onChange={(event) => setLoopCount(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950"
                      onClick={() =>
                        withBusyState("Saving project config...", async () => {
                          await persistProjectConfig();
                        })
                      }
                      disabled={busyLabel !== null}
                    >
                      Save Project Config
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                      onClick={() => setWorkflowStep(1)}
                      disabled={busyLabel !== null}
                    >
                      Continue to Character
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                      onClick={() => setScreen("home")}
                      disabled={busyLabel !== null}
                    >
                      Back
                    </button>
                  </div>
                </div>
              )}

              {workflowStep === 2 && (
                <div className="space-y-5">
                  <h3 className="text-2xl font-semibold">Generate Spritesheet</h3>

                  <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                    <label className="block text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                      Animation Description
                    </label>
                    <textarea
                      value={animationPrompt}
                      onChange={(event) => setAnimationPrompt(event.target.value)}
                      rows={4}
                      className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2 text-sm"
                    />

                    <label className="block text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                      Style Notes (Optional)
                    </label>
                    <textarea
                      value={styleNotes}
                      onChange={(event) => setStyleNotes(event.target.value)}
                      rows={3}
                      className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2 text-sm"
                    />
                  </div>

                  {hasReference && (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        Reference Image
                      </p>
                      <div className="preview-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={currentReferencePreviewUrl ?? ""}
                          alt="Reference character"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950 disabled:opacity-40"
                      onClick={generateSpritesheet}
                      disabled={!hasReference || busyLabel !== null}
                    >
                      Generate Spritesheet
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                      onClick={() => setWorkflowStep(1)}
                      disabled={busyLabel !== null}
                    >
                      Back
                    </button>
                  </div>
                </div>
              )}

              {workflowStep === 3 && (
                <div className="space-y-5">
                  <h3 className="text-2xl font-semibold">Edit Revisions</h3>

                  {!hasRevisions ? (
                    <p className="rounded-2xl border border-white/20 bg-black/20 px-4 py-3 text-sm text-zinc-300">
                      Generate the first spritesheet revision in step 3.
                    </p>
                  ) : (
                    <>
                      <div className="rounded-2xl border border-white/20 bg-black/20 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-zinc-200">
                            Revision {selectedRevisionIndex + 1} of{" "}
                            {activeProject.spritesheetRevisions.length}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="rounded-lg bg-white/20 px-3 py-1 text-xs font-bold"
                              aria-label="Previous revision"
                              onClick={() => selectRevision(selectedRevisionIndex - 1)}
                              disabled={selectedRevisionIndex <= 0 || busyLabel !== null}
                            >
                              {"<"}
                            </button>
                            <button
                              type="button"
                              className="rounded-lg bg-white/20 px-3 py-1 text-xs font-bold"
                              aria-label="Next revision"
                              onClick={() => selectRevision(selectedRevisionIndex + 1)}
                              disabled={
                                selectedRevisionIndex >=
                                  activeProject.spritesheetRevisions.length - 1 ||
                                busyLabel !== null
                              }
                            >
                              {">"}
                            </button>
                          </div>
                        </div>
                        {currentRevision && (
                          <>
                            <p className="mt-2 text-xs text-zinc-400">
                              {currentRevision.label} • {formatTimestamp(currentRevision.createdAt)}
                            </p>
                            <div className="preview-frame mt-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={currentSpritesheetPreviewUrl ?? ""}
                                alt="Selected spritesheet revision"
                                className="h-full w-full object-contain"
                              />
                            </div>
                          </>
                        )}
                      </div>

                      <div className="rounded-2xl border border-white/20 bg-black/20 p-4">
                        <label className="block text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                          Edit Prompt
                        </label>
                        <textarea
                          value={editPrompt}
                          onChange={(event) => setEditPrompt(event.target.value)}
                          rows={4}
                          className="mt-2 w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2 text-sm"
                        />

                        <label className="mt-3 flex items-center gap-2 text-sm text-zinc-200">
                          <input
                            type="checkbox"
                            checked={useMask}
                            onChange={(event) => setUseMask(event.target.checked)}
                          />
                          Enable mask painting for targeted edits
                        </label>

                        {useMask && currentSpritesheetPreviewUrl && (
                          <div className="mt-3">
                            <MaskPainter
                              imageSrc={currentSpritesheetPreviewUrl}
                              onMaskChange={setMaskDataUrl}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950 disabled:opacity-40"
                          onClick={applyEdit}
                          disabled={!currentRevision || busyLabel !== null}
                        >
                          Apply Edit (New Revision)
                        </button>
                        <button
                          type="button"
                          className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                          onClick={() => setWorkflowStep(4)}
                          disabled={!currentRevision || busyLabel !== null}
                        >
                          Continue to Split + GIF
                        </button>
                        <button
                          type="button"
                          className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                          onClick={() => setWorkflowStep(2)}
                          disabled={busyLabel !== null}
                        >
                          Back
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {workflowStep === 4 && (
                <div className="space-y-5">
                  <h3 className="text-2xl font-semibold">Split + GIF Preview</h3>

                  {currentSpritesheetPreviewUrl ? (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        Selected Revision
                      </p>
                      <div className="preview-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={currentSpritesheetPreviewUrl}
                          alt="Spritesheet for split"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-white/20 bg-black/20 px-4 py-3 text-sm text-zinc-300">
                      Select a revision in step 4 first.
                    </p>
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Frame Order</span>
                      <select
                        value={splitOrder}
                        onChange={(event) => setSplitOrder(event.target.value as SplitOrder)}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      >
                        <option value="row-major">Row Major</option>
                        <option value="column-major">Column Major</option>
                      </select>
                    </label>

                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">FPS</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={fps}
                        onChange={(event) => setFps(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>

                    <label className="space-y-1 text-sm">
                      <span className="text-zinc-300">Loop Count (0 = infinite)</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={loopCount}
                        onChange={(event) => setLoopCount(Number(event.target.value))}
                        className="w-full rounded-xl border border-white/25 bg-white/5 px-3 py-2"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950 disabled:opacity-40"
                      onClick={splitFramesFromSheet}
                      disabled={!currentRevision || busyLabel !== null}
                    >
                      Split Frames
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm disabled:opacity-40"
                      onClick={generateGifPreview}
                      disabled={frames.length < 2 || busyLabel !== null}
                    >
                      Render GIF Preview
                    </button>
                    <button
                      type="button"
                      className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                      onClick={() => setWorkflowStep(3)}
                      disabled={busyLabel !== null}
                    >
                      Back
                    </button>
                  </div>

                  {frames.length > 0 && (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <p className="text-sm text-zinc-300">Extracted {frames.length} frames.</p>
                      <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6">
                        {frames.map((frame) => (
                          <div
                            key={`${frame.index}-${frame.row}-${frame.column}`}
                            className="rounded-lg border border-white/20 bg-black/20 p-1"
                            title={`Frame ${frame.index} (r${frame.row}, c${frame.column})`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={frame.dataUrl}
                              alt={`Frame ${frame.index}`}
                              className="h-16 w-full object-contain"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {gifDataUrl && (
                    <div className="space-y-3 rounded-2xl border border-white/20 bg-black/20 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                        GIF Preview
                      </p>
                      <div className="preview-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={gifDataUrl}
                          alt="GIF preview"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </main>
        )}
      </div>
    </div>
  );
}
