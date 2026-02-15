# Spritesheeter Build Progress

## Objective
Build a full Next.js app that helps users create spritesheets, revise them with targeted edits, split frames, and render GIF previews using Gemini (Nano Banana Pro) + ffmpeg.

## Plan
- [x] Bootstrap Next.js 16 app in this workspace
- [x] Install core dependencies (`@google/genai`, `sharp`, `ffmpeg-static`)
- [x] Implement Gemini API utilities and prompt templates
- [x] Implement API routes for character generation, background removal, spritesheet generation, spritesheet edits
- [x] Implement API routes for splitting frames and generating GIF previews
- [x] Build step-based UI with upload/generate flow, optional background removal, generation/editing controls, mask painter, frame split, GIF preview
- [x] Apply modern glassy purple visual system across app
- [x] Add setup docs and environment variable guidance
- [x] Run lint/build validation

## Decisions
- Use raw Gemini API via official `@google/genai` SDK to support multi-image workflows and mask-based edit prompting.
- Use ffmpeg CLI through `ffmpeg-static` for GIF rendering reliability.
- Keep all generated assets client-side (data URLs) for quick iteration and no DB requirement.

## Work Log
- 2026-02-15: Created fresh Next.js 16 project scaffold.
- 2026-02-15: Installed image + processing dependencies.
- 2026-02-15: Added Gemini prompt templates for character generation, background removal, spritesheet generation, and edit/inpainting workflows.
- 2026-02-15: Implemented server routes for generation/edit steps plus frame splitting and ffmpeg GIF rendering.
- 2026-02-15: Built full multi-step app UI with live preview panel and mask painting controls.
- 2026-02-15: Applied glassy purple visual theme and custom font system.
- 2026-02-15: Added `.env.example` and updated `README.md` with setup and API route documentation.
- 2026-02-15: Verified with `pnpm lint` and `pnpm build`.
- 2026-02-15: Patched GIF generation to fall back to system `ffmpeg` when `ffmpeg-static` binary is missing and added `FFMPEG_PATH` override support.
- 2026-02-15: Migrated project package manager to pnpm (`packageManager` metadata, pnpm lockfile, README commands), replacing npm lockfile.
