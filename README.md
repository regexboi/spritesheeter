# Spritesheeter

Spritesheeter is a Next.js app for project-based spritesheet generation with Gemini, iterative revisions, and Cloudflare R2-backed asset storage.

## Features

- Project homepage flow:
  - `Start New Project`
  - `Open Existing Project`
- New project creation with project name + generated project ID
- Cloudflare R2 persistence for:
  - Reference images
  - Spritesheet revisions
  - GIF previews
- Stage-by-stage workflow screens:
  1. Character source
  2. Project config
  3. Generate spritesheet
  4. Edit revisions
  5. Split + GIF
- Revision history navigation (previous/next)
- Model selection per project config (default: `gemini-2.5-flash-image`)
- Loading overlay animation during long-running operations

## Stack

- Next.js 16 + React 19 + TypeScript
- Gemini API via `@google/genai`
- Cloudflare R2 via AWS S3-compatible SDK (`@aws-sdk/client-s3`)
- `sharp` for image operations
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

Set values in `.env.local`:

- `GEMINI_API_KEY`
- `R2_ACCOUNT_ID`
- `R2_BUCKET`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- Optional: `R2_PUBLIC_BASE_URL` (if your bucket is public)

3. Run development server:

```bash
pnpm dev
```

4. Open [http://localhost:3000](http://localhost:3000)

## API Routes

Gemini/image pipeline:

- `POST /api/gemini/character`
- `POST /api/gemini/background-remove`
- `POST /api/gemini/spritesheet`
- `POST /api/gemini/edit`
- `POST /api/spritesheet/split`
- `POST /api/spritesheet/gif`

Project + R2 persistence:

- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:projectId`
- `PATCH /api/projects/:projectId`
- `POST /api/projects/:projectId/reference`
- `POST /api/projects/:projectId/revisions`
- `POST /api/projects/:projectId/gif`

## Notes

- If `R2_PUBLIC_BASE_URL` is not set, the app serves signed URLs for project assets.
- If you see ffmpeg errors (`ENOENT`), install host `ffmpeg` or set `FFMPEG_PATH`.
