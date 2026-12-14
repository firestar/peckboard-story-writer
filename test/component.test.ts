// The component's `handle` export over fake host functions (the SDK's
// `hostCall`): payload parsing, verdict strings, and a narrower grant.
import { beforeEach, describe, expect, it } from "vitest";
import { callerScope, docStore, fakeCards, fileWrites, hostCalls, pluginSettings, setHandlers } from "./fakeHost";
import { handle } from "../src/index";

function verdict(s: string): any {
  expect(typeof s).toBe("string");
  return JSON.parse(s);
}

describe("component handle export", () => {
  beforeEach(() => {
    setHandlers({
      ...docStore().handlers,
      ...callerScope("proj-1"),
      ...fakeCards().handlers,
      ...fileWrites().handlers,
      ...pluginSettings(),
      peckboard_list_models: () => ({ models: [{ id: "mock:a", display_name: "A", provider: "mock" }] }),
    });
  });

  it("serves the Story page on http.request.before", () => {
    const v = verdict(handle("http.request.before", JSON.stringify({ method: "GET", path: "/plugin-api/v1/story-writer" })));
    expect(v.verdict).toBe("allow");
    expect(v.payload.status).toBe(200);
    expect(v.payload.headers["content-type"]).toContain("text/html");
    expect(v.payload.body).toContain("<script");
  });

  it("answers an authed route with JSON from the store and models", () => {
    const v = verdict(
      handle("http.request.authed", JSON.stringify({ method: "GET", path: "/api/plugin-ui/story-writer/models", user: { id: "u" } })),
    );
    expect(v.payload.status).toBe(200);
    expect(JSON.parse(v.payload.body).models[0].id).toBe("mock:a");
    expect(hostCalls.map((c) => c.name)).toContain("peckboard_list_models");
  });

  it("runs an MCP tool and returns its result as an allow payload", () => {
    const v = verdict(handle("mcp.tool.invoke", JSON.stringify({ tool: "story_get_brief", arguments: {}, context: {} })));
    expect(v.verdict).toBe("allow");
    expect(v.payload.error).toBeUndefined();
  });

  it("refuses an unknown tool and tolerates a malformed payload", () => {
    expect(verdict(handle("mcp.tool.invoke", JSON.stringify({ tool: "nope", arguments: {} }))).verdict).toBe("cancel");
    expect(verdict(handle("mcp.tool.invoke", "not json")).verdict).toBe("cancel");
    expect(verdict(handle("some.other.hook", "{}")).verdict).toBe("skip");
  });

  it("surfaces a denied host call (narrower grant) as an error, not a crash", () => {
    setHandlers({
      ...docStore().handlers,
      ...callerScope("proj-1"),
      peckboard_list_models: () => {
        throw "denied: capability 'models' is not granted";
      },
    });
    const v = verdict(
      handle("http.request.authed", JSON.stringify({ method: "GET", path: "/api/plugin-ui/story-writer/models", user: { id: "u" } })),
    );
    expect(v.payload.status).toBeGreaterThanOrEqual(400);
    expect(v.payload.body).toContain("denied");
  });
});
