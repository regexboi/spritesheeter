# Spritesheeter

Spritesheeter is a Next.js app for creating animation spritesheets with Gemini (Nano Banana Pro), iterating with targeted edit prompts and painted masks, then splitting frames and rendering GIF previews.

## Features

- Character source step:
  - Upload a reference character image
  - Or generate one with Gemini (`gemini-3-pro-image-preview`)
  - Optional background removal with Gemini
- Spritesheet generation step:
  - Prompt-based animation generation from reference character
  - Configurable rows, columns, frame width, frame height
  - Strict output normalization to requested grid size
- Edit step:
  - Iterative edit prompts
  - Optional mask painting to localize edits
  - Undo via in-session version history
- Export step:
  - Split spritesheet into individual PNG frames with row/column-major ordering
  - Render GIF preview via `ffmpeg-static`

## Stack

- Next.js 16 + React 19 + TypeScript
- Gemini API via official `@google/genai` SDK (raw model calls)
- `sharp` for image sizing/extraction
- `ffmpeg-static` for GIF generation

## Setup

1. Install dependencies:

```bash
pnpm install
```

If your pnpm setup blocks dependency scripts, approve required builds:

```bash
pnpm approve-builds
```

2. Configure environment:

```bash
cp .env.example .env.local
```

Set `GEMINI_API_KEY` in `.env.local`.

3. Run development server:

```bash
pnpm dev
```

4. Open [http://localhost:3000](http://localhost:3000)

## API Routes

- `POST /api/gemini/character`
- `POST /api/gemini/background-remove`
- `POST /api/gemini/spritesheet`
- `POST /api/gemini/edit`
- `POST /api/spritesheet/split`
- `POST /api/spritesheet/gif`

## Notes

- The app uses direct Gemini model calls for image generation/edit workflows to keep full control over multimodal request payloads and mask-assisted editing prompts.
- Generated assets are currently session-local (client state), not persisted to a database.
- GIF rendering prefers `ffmpeg-static` but automatically falls back to system `ffmpeg` when the packaged binary is missing.
- If you see `spawn ... ffmpeg ENOENT`, install `ffmpeg` on the host or set `FFMPEG_PATH` in `.env.local`.
