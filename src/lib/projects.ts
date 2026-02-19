import { randomUUID } from "node:crypto";
import { base64ToBuffer, parseDataUrl } from "@/lib/image-utils";
import { DEFAULT_GEMINI_IMAGE_MODEL } from "@/lib/image-models";
import {
  getObjectStringFromR2,
  getR2AssetUrl,
  listObjectKeysFromR2,
  putObjectToR2,
} from "@/lib/r2";

export interface ProjectConfig {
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

export interface ProjectAsset {
  id: string;
  key: string;
  mimeType: string;
  createdAt: string;
  label: string;
}

export interface ProjectRevision extends ProjectAsset {
  editPrompt?: string;
}

export interface ProjectManifest {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  config: ProjectConfig;
  referenceImage?: ProjectAsset;
  spritesheetRevisions: ProjectRevision[];
  gifs: ProjectAsset[];
}

export interface ProjectAssetWithUrl extends ProjectAsset {
  url: string;
}

export interface ProjectRevisionWithUrl extends ProjectRevision {
  url: string;
}

export interface ProjectResponse {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  config: ProjectConfig;
  referenceImage: ProjectAssetWithUrl | null;
  spritesheetRevisions: ProjectRevisionWithUrl[];
  gifs: ProjectAssetWithUrl[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  revisionCount: number;
}

export interface CreateProjectInput {
  name: string;
}

export interface UpdateProjectInput {
  name?: string;
  config?: Partial<ProjectConfig>;
}

export interface SaveReferenceInput {
  dataUrl: string;
  label: string;
}

export interface SaveRevisionInput {
  dataUrl: string;
  label: string;
  editPrompt?: string;
}

export interface SaveGifInput {
  dataUrl: string;
  label: string;
}

const PROJECT_ROOT_PREFIX = "projects/";

function getProjectManifestKey(projectId: string): string {
  return `${PROJECT_ROOT_PREFIX}${projectId}/project.json`;
}

function toExtension(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized === "image/png") return "png";
  if (normalized === "image/jpeg") return "jpg";
  if (normalized === "image/webp") return "webp";
  if (normalized === "image/gif") return "gif";
  return "bin";
}

function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function createDefaultConfig(): ProjectConfig {
  return {
    imageModel: DEFAULT_GEMINI_IMAGE_MODEL,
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
}

async function writeManifest(manifest: ProjectManifest): Promise<void> {
  await putObjectToR2({
    key: getProjectManifestKey(manifest.id),
    body: JSON.stringify(manifest, null, 2),
    contentType: "application/json",
  });
}

async function readManifest(projectId: string): Promise<ProjectManifest | null> {
  const raw = await getObjectStringFromR2(getProjectManifestKey(projectId));
  if (!raw) {
    return null;
  }

  return JSON.parse(raw) as ProjectManifest;
}

async function mapAssetWithUrl<TAsset extends ProjectAsset>(
  asset: TAsset,
): Promise<TAsset & { url: string }> {
  const url = await getR2AssetUrl(asset.key);
  return { ...asset, url };
}

async function mapManifestToResponse(manifest: ProjectManifest): Promise<ProjectResponse> {
  const referenceImage = manifest.referenceImage
    ? await mapAssetWithUrl(manifest.referenceImage)
    : null;
  const spritesheetRevisions = await Promise.all(
    manifest.spritesheetRevisions.map(async (revision) => await mapAssetWithUrl(revision)),
  );
  const gifs = await Promise.all(
    manifest.gifs.map(async (asset) => await mapAssetWithUrl(asset)),
  );

  return {
    id: manifest.id,
    name: manifest.name,
    createdAt: manifest.createdAt,
    updatedAt: manifest.updatedAt,
    config: manifest.config,
    referenceImage,
    spritesheetRevisions,
    gifs,
  };
}

async function storeDataUrlAsAsset(params: {
  projectId: string;
  folder: string;
  dataUrl: string;
  label: string;
}): Promise<ProjectAsset> {
  const parsed = parseDataUrl(params.dataUrl);
  const ext = toExtension(parsed.mimeType);
  const id = randomUUID();
  const key = `${PROJECT_ROOT_PREFIX}${params.projectId}/${params.folder}/${id}.${ext}`;
  const createdAt = new Date().toISOString();

  await putObjectToR2({
    key,
    body: base64ToBuffer(parsed.data),
    contentType: parsed.mimeType,
  });

  return {
    id,
    key,
    mimeType: parsed.mimeType,
    createdAt,
    label: params.label,
  };
}

export async function createProject(input: CreateProjectInput): Promise<ProjectResponse> {
  const name = sanitizeName(input.name);
  if (!name) {
    throw new Error("Project name is required.");
  }

  const now = new Date().toISOString();
  const manifest: ProjectManifest = {
    id: randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    config: createDefaultConfig(),
    spritesheetRevisions: [],
    gifs: [],
  };

  await writeManifest(manifest);
  return await mapManifestToResponse(manifest);
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const keys = await listObjectKeysFromR2(PROJECT_ROOT_PREFIX);
  const manifestKeys = keys.filter((key) => key.endsWith("/project.json"));

  const manifests = await Promise.all(
    manifestKeys.map(async (key) => {
      const raw = await getObjectStringFromR2(key);
      return raw ? (JSON.parse(raw) as ProjectManifest) : null;
    }),
  );

  return manifests
    .filter((manifest): manifest is ProjectManifest => Boolean(manifest))
    .map((manifest) => ({
      id: manifest.id,
      name: manifest.name,
      createdAt: manifest.createdAt,
      updatedAt: manifest.updatedAt,
      revisionCount: manifest.spritesheetRevisions.length,
    }))
    .sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));
}

export async function getProject(projectId: string): Promise<ProjectResponse | null> {
  const manifest = await readManifest(projectId);
  if (!manifest) {
    return null;
  }

  return await mapManifestToResponse(manifest);
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectInput,
): Promise<ProjectResponse> {
  const manifest = await readManifest(projectId);
  if (!manifest) {
    throw new Error("Project not found.");
  }

  const nextName = input.name ? sanitizeName(input.name) : manifest.name;
  if (!nextName) {
    throw new Error("Project name cannot be empty.");
  }

  manifest.name = nextName;
  if (input.config) {
    manifest.config = {
      ...manifest.config,
      ...input.config,
    };
  }
  manifest.updatedAt = new Date().toISOString();

  await writeManifest(manifest);
  return await mapManifestToResponse(manifest);
}

export async function setProjectReference(
  projectId: string,
  input: SaveReferenceInput,
): Promise<ProjectResponse> {
  const manifest = await readManifest(projectId);
  if (!manifest) {
    throw new Error("Project not found.");
  }

  const asset = await storeDataUrlAsAsset({
    projectId,
    folder: "reference",
    dataUrl: input.dataUrl,
    label: input.label,
  });

  manifest.referenceImage = asset;
  manifest.updatedAt = new Date().toISOString();

  await writeManifest(manifest);
  return await mapManifestToResponse(manifest);
}

export async function addProjectRevision(
  projectId: string,
  input: SaveRevisionInput,
): Promise<ProjectResponse> {
  const manifest = await readManifest(projectId);
  if (!manifest) {
    throw new Error("Project not found.");
  }

  const asset = await storeDataUrlAsAsset({
    projectId,
    folder: "revisions",
    dataUrl: input.dataUrl,
    label: input.label,
  });

  manifest.spritesheetRevisions.push({
    ...asset,
    editPrompt: input.editPrompt,
  });
  manifest.updatedAt = new Date().toISOString();

  await writeManifest(manifest);
  return await mapManifestToResponse(manifest);
}

export async function addProjectGif(
  projectId: string,
  input: SaveGifInput,
): Promise<ProjectResponse> {
  const manifest = await readManifest(projectId);
  if (!manifest) {
    throw new Error("Project not found.");
  }

  const asset = await storeDataUrlAsAsset({
    projectId,
    folder: "gifs",
    dataUrl: input.dataUrl,
    label: input.label,
  });

  manifest.gifs.push(asset);
  manifest.updatedAt = new Date().toISOString();

  await writeManifest(manifest);
  return await mapManifestToResponse(manifest);
}
