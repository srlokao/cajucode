// @effect-diagnostics nodeBuiltinImport:off globalFetch:off - This is a build-time script that runs without an Effect runtime.
// @effect-diagnostics globalConsole:off - standalone maintenance command output.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

type JsonObject = Record<string, unknown>;

const repoRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const forkManifestPath = NodePath.join(repoRoot, "apps/server/src/provider/model-manifest.json");
const upstreamManifestUrl =
  "https://raw.githubusercontent.com/pingdotgg/t3code/main/apps/server/src/provider/model-manifest.json";
const fetchTimeoutMs = 30_000;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseUpdatedAt(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function mergeModelManifest<Manifest extends JsonObject>(
  fork: Manifest,
  upstream: JsonObject,
): Manifest | null {
  if (upstream.version !== fork.version) {
    throw new Error(
      `Upstream model manifest version ${String(upstream.version)} does not match fork version ${String(fork.version)}.`,
    );
  }
  if (!isJsonObject(upstream.currentModels) || !isJsonObject(upstream.providers)) {
    throw new Error("Upstream model manifest must have currentModels and providers objects.");
  }

  const upstreamUpdatedAt = parseUpdatedAt(upstream.updatedAt);
  if (upstreamUpdatedAt === null || upstreamUpdatedAt <= (parseUpdatedAt(fork.updatedAt) ?? 0)) {
    return null;
  }
  if (
    NodeUtil.isDeepStrictEqual(upstream.currentModels, fork.currentModels) &&
    NodeUtil.isDeepStrictEqual(upstream.providers, fork.providers)
  ) {
    return null;
  }

  // Upstream's version gates target upstream's code, so the fork keeps its version and compatibility.
  return {
    ...fork,
    updatedAt: upstream.updatedAt,
    currentModels: upstream.currentModels,
    providers: upstream.providers,
  };
}

async function fetchUpstreamManifest(): Promise<JsonObject> {
  const response = await fetch(upstreamManifestUrl, {
    signal: AbortSignal.timeout(fetchTimeoutMs),
  });
  if (response.status !== 200) {
    throw new Error(`Fetching ${upstreamManifestUrl} returned HTTP ${response.status}.`);
  }
  const upstream: unknown = await response.json();
  if (!isJsonObject(upstream)) {
    throw new Error("Upstream model manifest is not a JSON object.");
  }
  return upstream;
}

async function syncModelManifest(): Promise<void> {
  const upstream = await fetchUpstreamManifest();
  const originalText = NodeFS.readFileSync(forkManifestPath, "utf8");
  const fork: JsonObject = JSON.parse(originalText);
  const merged = mergeModelManifest(fork, upstream);
  if (merged === null) {
    console.log("already up to date");
    return;
  }

  // One line on purpose: `vp fmt` then breaks only what is too wide, which keeps later diffs small.
  NodeFS.writeFileSync(forkManifestPath, `${JSON.stringify(merged)}\n`);
  try {
    // Import only after the write: modules are cached, and importing decodes the bundled
    // manifest with the server schema, so an invalid file throws here.
    await import(new URL("../apps/server/src/provider/ModelManifest.ts", import.meta.url).href);
  } catch (error) {
    NodeFS.writeFileSync(forkManifestPath, originalText);
    throw new Error("Synced model manifest failed validation; the original file was restored.", {
      cause: error,
    });
  }
  console.log(`updated model manifest to ${String(merged.updatedAt)}`);
}

if (import.meta.main) {
  await syncModelManifest();
}
