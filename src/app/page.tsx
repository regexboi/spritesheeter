"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { MaskPainter } from "@/components/MaskPainter";

type SourceMode = "upload" | "generate";
type SplitOrder = "row-major" | "column-major";

interface SplitFrame {
  index: number;
  row: number;
  column: number;
  dataUrl: string;
}

interface ApiError {
  error?: string;
}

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

async function postJson<TResponse>(
  path: string,
  payload: unknown,
): Promise<TResponse> {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const json = (await response.json()) as TResponse & ApiError;
  if (!response.ok) {
    throw new Error(json.error ?? `Request failed (${response.status})`);
  }

  return json;
}

export default function Home() {
  const [currentStep, setCurrentStep] = useState(0);

  const [sourceMode, setSourceMode] = useState<SourceMode>("upload");
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<string | null>(
    null,
  );
  const [characterPrompt, setCharacterPrompt] = useState(
    "A nimble cyberpunk fox rogue with neon trim and a short scarf",
  );
  const [removeBackground, setRemoveBackground] = useState(false);

  const [animationPrompt, setAnimationPrompt] = useState(
    "8-frame side-view run cycle with strong anticipation and readable contact poses",
  );
  const [styleNotes, setStyleNotes] = useState(
    "2D game art, clean outlines, medium detail, transparent background",
  );
  const [rows, setRows] = useState(2);
  const [columns, setColumns] = useState(4);
  const [frameWidth, setFrameWidth] = useState(256);
  const [frameHeight, setFrameHeight] = useState(256);

  const [spritesheetHistory, setSpritesheetHistory] = useState<string[]>([]);
  const [editPrompt, setEditPrompt] = useState(
    "Increase motion smear on the hands and add subtle cloth flutter",
  );
  const [useMask, setUseMask] = useState(false);
  const [maskDataUrl, setMaskDataUrl] = useState<string | null>(null);

  const [splitOrder, setSplitOrder] = useState<SplitOrder>("row-major");
  const [frames, setFrames] = useState<SplitFrame[]>([]);
  const [fps, setFps] = useState(12);
  const [loopCount, setLoopCount] = useState(0);
  const [gifDataUrl, setGifDataUrl] = useState<string | null>(null);

  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentSpritesheet = useMemo(() => {
    if (spritesheetHistory.length === 0) {
      return null;
    }

    return spritesheetHistory[spritesheetHistory.length - 1];
  }, [spritesheetHistory]);

  const canAdvanceToGeneration = Boolean(referenceImageDataUrl);
  const canAdvanceToEditing = Boolean(currentSpritesheet);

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

  const onReferenceFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    await withBusyState("Loading image...", async () => {
      const dataUrl = await fileToDataUrl(file);
      setReferenceImageDataUrl(dataUrl);
      setSpritesheetHistory([]);
      setFrames([]);
      setGifDataUrl(null);
    });
  };

  const generateCharacter = async () => {
    await withBusyState("Generating character with Gemini...", async () => {
      const result = await postJson<{ imageDataUrl: string }>(
        "/api/gemini/character",
        {
          prompt: characterPrompt,
        },
      );

      setReferenceImageDataUrl(result.imageDataUrl);
      setSourceMode("generate");
      setSpritesheetHistory([]);
      setFrames([]);
      setGifDataUrl(null);
    });
  };

  const runBackgroundRemoval = async () => {
    if (!referenceImageDataUrl) {
      return;
    }

    await withBusyState("Removing background with Gemini...", async () => {
      const result = await postJson<{ imageDataUrl: string }>(
        "/api/gemini/background-remove",
        {
          imageDataUrl: referenceImageDataUrl,
        },
      );

      setReferenceImageDataUrl(result.imageDataUrl);
      setSpritesheetHistory([]);
      setFrames([]);
      setGifDataUrl(null);
    });
  };

  const generateSpritesheet = async () => {
    if (!referenceImageDataUrl) {
      setErrorMessage("Create or upload a reference character image first.");
      return;
    }

    await withBusyState("Generating spritesheet with Gemini...", async () => {
      const result = await postJson<{ imageDataUrl: string }>(
        "/api/gemini/spritesheet",
        {
          referenceImageDataUrl,
          animationPrompt,
          styleNotes,
          rows,
          columns,
          frameWidth,
          frameHeight,
        },
      );

      setSpritesheetHistory([result.imageDataUrl]);
      setFrames([]);
      setGifDataUrl(null);
      setCurrentStep(2);
    });
  };

  const applyEdit = async () => {
    if (!currentSpritesheet) {
      return;
    }

    await withBusyState("Applying spritesheet edit...", async () => {
      const result = await postJson<{ imageDataUrl: string }>("/api/gemini/edit", {
        spritesheetDataUrl: currentSpritesheet,
        editPrompt,
        maskDataUrl: useMask ? maskDataUrl : null,
        rows,
        columns,
        frameWidth,
        frameHeight,
      });

      setSpritesheetHistory((previous) => [...previous, result.imageDataUrl]);
      setFrames([]);
      setGifDataUrl(null);
    });
  };

  const undoEdit = () => {
    setSpritesheetHistory((previous) => {
      if (previous.length <= 1) {
        return previous;
      }

      return previous.slice(0, -1);
    });
    setFrames([]);
    setGifDataUrl(null);
  };

  const splitFramesFromSheet = async () => {
    if (!currentSpritesheet) {
      return;
    }

    await withBusyState("Splitting spritesheet into frames...", async () => {
      const result = await postJson<{ frames: SplitFrame[] }>(
        "/api/spritesheet/split",
        {
          spritesheetDataUrl: currentSpritesheet,
          rows,
          columns,
          frameWidth,
          frameHeight,
          order: splitOrder,
        },
      );

      setFrames(result.frames);
      setGifDataUrl(null);
      setCurrentStep(3);
    });
  };

  const generateGifPreview = async () => {
    if (frames.length < 2) {
      setErrorMessage("Split at least 2 frames first.");
      return;
    }

    await withBusyState("Rendering GIF with ffmpeg...", async () => {
      const result = await postJson<{ gifDataUrl: string }>(
        "/api/spritesheet/gif",
        {
          framesDataUrls: frames.map((frame) => frame.dataUrl),
          fps,
          loopCount,
        },
      );

      setGifDataUrl(result.gifDataUrl);
    });
  };

  return (
    <div className="min-h-screen bg-page-pattern text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8 rounded-3xl border border-white/20 bg-white/10 p-6 backdrop-blur-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-fuchsia-200">
            Nano Banana Pro + Next.js
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Spritesheeter
          </h1>
          <p className="mt-3 max-w-3xl text-zinc-200">
            Build a character reference, generate consistent spritesheets, apply
            targeted masked edits, split frames, and render in-game style GIF
            previews.
          </p>
        </header>

        <div className="mb-6 grid gap-3 sm:grid-cols-4">
          {[
            "1. Character",
            "2. Generate",
            "3. Edit",
            "4. Split + GIF",
          ].map((label, index) => (
            <button
              key={label}
              type="button"
              className={`rounded-2xl border px-4 py-3 text-left text-sm backdrop-blur-xl transition ${
                currentStep === index
                  ? "border-fuchsia-300 bg-fuchsia-200/30 text-white"
                  : "border-white/20 bg-white/10 hover:bg-white/15"
              }`}
              onClick={() => setCurrentStep(index)}
              disabled={busyLabel !== null}
            >
              {label}
            </button>
          ))}
        </div>

        {busyLabel && (
          <div className="mb-4 rounded-2xl border border-cyan-200/30 bg-cyan-200/20 px-4 py-3 text-sm text-cyan-100">
            {busyLabel}
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 rounded-2xl border border-red-200/30 bg-red-500/20 px-4 py-3 text-sm text-red-100">
            {errorMessage}
          </div>
        )}

        <main className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <section className="space-y-6 rounded-3xl border border-white/20 bg-white/10 p-5 backdrop-blur-2xl sm:p-6">
            {currentStep === 0 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-semibold">Character Source</h2>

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
                    Generate with Nano Banana Pro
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

                <label className="flex items-center gap-2 text-sm text-zinc-200">
                  <input
                    type="checkbox"
                    checked={removeBackground}
                    onChange={(event) => setRemoveBackground(event.target.checked)}
                  />
                  Offer background removal before generation
                </label>

                {removeBackground && referenceImageDataUrl && (
                  <button
                    type="button"
                    className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                    onClick={runBackgroundRemoval}
                    disabled={busyLabel !== null}
                  >
                    Remove Background
                  </button>
                )}

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950 disabled:opacity-40"
                    onClick={() => setCurrentStep(1)}
                    disabled={!canAdvanceToGeneration || busyLabel !== null}
                  >
                    Continue to Spritesheet Generation
                  </button>
                </div>
              </div>
            )}

            {currentStep === 1 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-semibold">Generate Spritesheet</h2>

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
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950"
                    onClick={generateSpritesheet}
                    disabled={busyLabel !== null}
                  >
                    Generate Spritesheet
                  </button>
                  <button
                    type="button"
                    className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                    onClick={() => setCurrentStep(0)}
                    disabled={busyLabel !== null}
                  >
                    Back
                  </button>
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-semibold">Edit and Iterate</h2>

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

                  {useMask && currentSpritesheet && (
                    <div className="mt-3">
                      <MaskPainter
                        imageSrc={currentSpritesheet}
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
                    disabled={!canAdvanceToEditing || busyLabel !== null}
                  >
                    Apply Edit
                  </button>
                  <button
                    type="button"
                    className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                    onClick={undoEdit}
                    disabled={spritesheetHistory.length <= 1 || busyLabel !== null}
                  >
                    Undo Last Edit
                  </button>
                  <button
                    type="button"
                    className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                    onClick={splitFramesFromSheet}
                    disabled={!canAdvanceToEditing || busyLabel !== null}
                  >
                    Continue to Split + GIF
                  </button>
                  <button
                    type="button"
                    className="rounded-xl bg-white/20 px-4 py-2 text-sm"
                    onClick={() => setCurrentStep(1)}
                    disabled={busyLabel !== null}
                  >
                    Back
                  </button>
                </div>
              </div>
            )}

            {currentStep === 3 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-semibold">Split and GIF Preview</h2>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-sm">
                    <span className="text-zinc-300">Frame Order</span>
                    <select
                      value={splitOrder}
                      onChange={(event) =>
                        setSplitOrder(event.target.value as SplitOrder)
                      }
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
                    className="rounded-xl bg-fuchsia-300 px-4 py-2 text-sm font-semibold text-fuchsia-950"
                    onClick={splitFramesFromSheet}
                    disabled={!currentSpritesheet || busyLabel !== null}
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
                    onClick={() => setCurrentStep(2)}
                    disabled={busyLabel !== null}
                  >
                    Back
                  </button>
                </div>

                {frames.length > 0 && (
                  <p className="text-sm text-zinc-300">Extracted {frames.length} frames.</p>
                )}
              </div>
            )}
          </section>

          <aside className="space-y-4 rounded-3xl border border-white/20 bg-white/10 p-5 backdrop-blur-2xl sm:p-6">
            <h3 className="text-lg font-semibold text-white">Live Preview</h3>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                Reference Character
              </p>
              <div className="preview-frame">
                {referenceImageDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={referenceImageDataUrl}
                    alt="Reference character"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <p className="px-3 text-center text-xs text-zinc-400">
                    Upload or generate a character.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                Current Spritesheet
              </p>
              <div className="preview-frame">
                {currentSpritesheet ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentSpritesheet}
                    alt="Generated spritesheet"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <p className="px-3 text-center text-xs text-zinc-400">
                    Generate a spritesheet in step 2.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                GIF Preview
              </p>
              <div className="preview-frame">
                {gifDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={gifDataUrl}
                    alt="GIF preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <p className="px-3 text-center text-xs text-zinc-400">
                    Split frames and render GIF in step 4.
                  </p>
                )}
              </div>
            </div>

            {frames.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-fuchsia-200/80">
                  Frame Strip
                </p>
                <div className="grid max-h-60 grid-cols-4 gap-2 overflow-y-auto pr-1">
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
          </aside>
        </main>
      </div>
    </div>
  );
}
