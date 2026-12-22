import { assert, describe, it } from "@effect/vitest";

import { mergeModelManifest } from "./sync-model-manifest.ts";

const fork = {
  version: 1,
  updatedAt: "2026-06-01T00:00:00Z",
  compatibility: [{ driver: "codex", versions: ">=1.0.0", source: "fork" }],
  currentModels: { codex: ["gpt-a"] },
  providers: { codex: { models: [{ slug: "gpt-a" }] } },
};

const upstream = {
  version: 1,
  updatedAt: "2026-06-02T00:00:00Z",
  compatibility: [{ driver: "codex", versions: ">=2.0.0", source: "upstream" }],
  currentModels: { codex: ["gpt-b"] },
  providers: { codex: { models: [{ slug: "gpt-b" }] } },
};

describe("mergeModelManifest", () => {
  it("takes upstream's models and release date and keeps the fork's version and compatibility", () => {
    const merged = mergeModelManifest(fork, upstream);

    assert.deepStrictEqual(merged, {
      version: 1,
      updatedAt: "2026-06-02T00:00:00Z",
      compatibility: fork.compatibility,
      currentModels: upstream.currentModels,
      providers: upstream.providers,
    });
    assert.deepStrictEqual(Object.keys(merged ?? {}), Object.keys(fork));
  });

  it("returns null when upstream is not strictly newer than the fork", () => {
    assert.isNull(mergeModelManifest(fork, { ...upstream, updatedAt: fork.updatedAt }));
    assert.isNull(mergeModelManifest(fork, { ...upstream, updatedAt: "2026-05-31T00:00:00Z" }));
  });

  it("returns null when upstream has no valid release date", () => {
    assert.isNull(mergeModelManifest(fork, { ...upstream, updatedAt: undefined }));
    assert.isNull(mergeModelManifest(fork, { ...upstream, updatedAt: "not a date" }));
  });

  it("returns null when the models are unchanged, even if upstream is newer", () => {
    assert.isNull(
      mergeModelManifest(fork, {
        ...upstream,
        currentModels: fork.currentModels,
        providers: fork.providers,
      }),
    );
  });

  it("throws when the manifest versions differ", () => {
    assert.throws(() => mergeModelManifest(fork, { ...upstream, version: 2 }), /version 2/);
  });

  it("throws when upstream lacks providers or currentModels objects", () => {
    assert.throws(
      () => mergeModelManifest(fork, { ...upstream, providers: undefined }),
      /currentModels and providers/,
    );
  });
});
