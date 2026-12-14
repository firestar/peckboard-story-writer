import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import { manifestJson } from "../src/manifest";

const manifest = JSON.parse(manifestJson());

// The hooks the peckboard:plugin@1.0.0 manifest accepts (SDK 1.0.0,
// docs/plugin-authors.md "Hooks"), and the capability each one's payload
// needs.
const HOOK_NEEDS: Record<string, string | null> = {
  "mcp.tool.invoke": null,
  "http.request.before": null,
  "http.request.authed": null,
  "timer.tick": null,
  "schedule.fire": null,
  "session.message.before": "sessions-read",
  "session.agent.ended": "sessions-read",
  "session.prehatch.answer": "sessions-write",
  "session.prehatch.cancel": "sessions-write",
  "session.user.answer": "questions",
  "question.pending": "questions",
  "card.step.after": "cards",
  "project.paused": "projects",
  "worker.blocked": "projects",
  "terminal.hosts.list": "ssh",
  "terminal.host.resolve": "ssh",
};

// Host function (legacy name) -> the capability that grants it.
const FUNCTION_CAPABILITY: Record<string, string> = {
  store_put: "store",
  store_get: "store",
  store_list: "store",
  store_delete: "store",
  get_plugin_setting: "settings",
  list_cards: "cards",
  create_card: "cards",
  update_card: "cards",
  read_file: "files-read",
  list_project_files: "files-read",
  write_file: "files-write",
  list_models: "models",
  caller_scope: "", // scope#caller-scope: always allowed
};

function calledHostFns(): Set<string> {
  const names = new Set<string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== "generated") walk(p);
      } else if (e.name.endsWith(".ts")) {
        for (const m of fs.readFileSync(p, "utf8").matchAll(/hostCall\(\s*"(?:peckboard_)?([A-Za-z0-9_]+)"/g)) {
          names.add(m[1]);
        }
      }
    }
  };
  walk("src");
  return names;
}

describe("manifest", () => {
  it("carries the identity fields", () => {
    expect(manifest.id).toBe("story-writer");
    expect(manifest.name).toBe("Story Writer");
    expect(manifest.description).toBeTruthy();
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("is committed as manifest.json, up to date", () => {
    expect(fs.readFileSync("manifest.json", "utf8")).toBe(manifestJson());
  });

  it("uses only top-level fields the 1.0.0 manifest knows", () => {
    const known = [
      "id", "name", "version", "description", "capabilities", "hooks_only", "hooks", "settings",
      "secrets", "network", "exec", "paths", "ssh", "mcp_tools", "routes", "ui", "schedules",
      "concurrency", "memory_mib", "deadline_secs",
    ];
    for (const k of Object.keys(manifest)) expect(known).toContain(k);
    expect(manifest.concurrency).toBe(1);
  });

  it("declares only 1.0.0 hooks, each with the capability its payload needs", () => {
    expect(manifest.hooks).toEqual([
      "mcp.tool.invoke",
      "http.request.before",
      "http.request.authed",
      "card.step.after",
      "timer.tick",
    ]);
    for (const hook of manifest.hooks) {
      expect(Object.keys(HOOK_NEEDS)).toContain(hook);
      const need = HOOK_NEEDS[hook];
      if (need) expect(manifest.capabilities).toContain(need);
    }
  });

  it("requests exactly the capabilities the code's host calls need, plus user-authority", () => {
    const called = calledHostFns();
    expect(called.size).toBeGreaterThan(5);
    const needed = new Set<string>(["user-authority"]);
    for (const fn of called) {
      expect(Object.keys(FUNCTION_CAPABILITY), `unknown host function ${fn}`).toContain(fn);
      if (FUNCTION_CAPABILITY[fn]) needed.add(FUNCTION_CAPABILITY[fn]);
    }
    expect(manifest.capabilities.slice().sort()).toEqual([...needed].sort());
    expect(manifest.hooks_only).toBeUndefined();
  });

  it("serves the page publicly and every authed route src/http.ts serves, each exactly once", () => {
    expect(manifest.routes.public).toEqual([{ method: "GET", path: "/plugin-api/v1/story-writer" }]);
    const src = fs.readFileSync("src/http.ts", "utf8");
    const served = Array.from(src.matchAll(/method === "(GET|POST)" && path === `\$\{API\}(\/[^`]+)`/g)).map(
      (m) => `${m[1]} /api/plugin-ui/story-writer${m[2]}`,
    );
    expect(served.length).toBeGreaterThan(5);
    const declared = manifest.routes.authed.map((r: any) => `${r.method} ${r.path}`);
    expect(declared.slice().sort()).toEqual(served.slice().sort());
    expect(new Set(declared).size).toBe(declared.length);
    for (const r of manifest.routes.authed) {
      expect(r.path.startsWith("/api/plugin-ui/story-writer/")).toBe(true);
    }
  });

  it("contributes a single project-level Story tab", () => {
    expect(manifest.ui.items).toHaveLength(1);
    expect(manifest.ui.items[0]).toMatchObject({
      kind: "project",
      id: "story-writer",
      label: "Story",
      path: "/plugin-api/v1/story-writer",
    });
    expect(manifest.ui.items[0].icon.startsWith("<svg")).toBe(true);
    expect(manifest.ui.items[0].icon.length).toBeLessThanOrEqual(8192);
  });

  it("declares the eleven worker tools, name-valid, with only 1.0.0 fields", () => {
    const names = manifest.mcp_tools.map((t: any) => t.name);
    expect(names).toEqual([
      "story_get_brief",
      "story_get_records",
      "story_submit_records",
      "story_submit_chapter",
      "story_update_state",
      "story_add_style_rules",
      "story_report_review",
      "story_cold_read_get_text",
      "story_submit_cold_read",
      "story_submit_cold_read_fixes",
      "story_submit_owner_review_fixes",
    ]);
    for (const tool of manifest.mcp_tools) {
      expect(Object.keys(tool).sort()).toEqual(["description", "input_schema", "name"]);
      expect(tool.name).toMatch(/^[a-z0-9_]{1,64}$/);
      expect(tool.description).toBeTruthy();
      expect(tool.input_schema.type).toBe("object");
    }
  });

  it("requires markdown/chapter on story_submit_chapter", () => {
    const tool = manifest.mcp_tools.find((t: any) => t.name === "story_submit_chapter");
    expect(tool.input_schema.required).toEqual(["chapter", "markdown"]);
  });

  it("requires one action per owner note on story_submit_owner_review_fixes", () => {
    const tool = manifest.mcp_tools.find((t: any) => t.name === "story_submit_owner_review_fixes");
    expect(tool.input_schema.required).toEqual(["chapter", "round", "resolutions"]);
    expect(tool.input_schema.properties.resolutions.items.properties.action.enum).toEqual(["fixed", "answered", "declined"]);
    expect(tool.input_schema.properties.resolutions.items.required).toEqual(["note", "action", "how"]);
  });

  it("declares the owner review routes", () => {
    const declared = manifest.routes.authed.map((r: any) => `${r.method} ${r.path}`);
    for (const route of ["note", "note/update", "note/delete", "decide"]) {
      expect(declared).toContain(`POST /api/plugin-ui/story-writer/review/${route}`);
    }
  });

  it("requires a verdict enum on story_report_review", () => {
    const tool = manifest.mcp_tools.find((t: any) => t.name === "story_report_review");
    expect(tool.input_schema.properties.verdict.enum).toEqual(["pass", "changes_requested"]);
    expect(tool.input_schema.required).toEqual(["chapter", "pass", "verdict", "notes"]);
  });

  it("declares the writer, chapter-writer and reviewer model settings, writer defaulting to Opus 5.5", () => {
    const ids = manifest.settings.map((s: any) => s.id);
    expect(ids).toEqual(["writer_model", "chapter_writer_model", "reviewer_model"]);
    for (const field of manifest.settings) {
      // SDK 1.0.0 has no `model` kind; model ids are strings.
      expect(field.type).toBe("string");
      expect(field.label).toBeTruthy();
      expect(field.secret).toBeFalsy();
    }
    const writer = manifest.settings.find((s: any) => s.id === "writer_model");
    expect(writer.default).toBe("claude:claude-opus-5-5@acc_00efb018b53b417996c3ec27f7ecc333");
    const reviewer = manifest.settings.find((s: any) => s.id === "reviewer_model");
    expect(reviewer.default).toBeUndefined();
    // Blank chapter writer = follow the pilot writer, so no default.
    const chapter = manifest.settings.find((s: any) => s.id === "chapter_writer_model");
    expect(chapter.default).toBeUndefined();
  });
});

// The registry compares its version against what the LOADED wasm manifest
// reports. If the manifest lags package.json, every upgrade "succeeds" but
// the upgrade-available chip never clears.
describe("manifest version source", () => {
  it("matches package.json exactly", async () => {
    const pkg = await import("../package.json");
    expect(manifest.version).toBe(pkg.version);
  });
});
