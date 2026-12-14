// The plugin manifest (peckboard:plugin@1.0.0 schema): identity,
// capabilities, hooks, the project "Story" tab, its authenticated data
// routes, and the eleven MCP tools worker sessions use to pull story context
// and push results. esbuild.mjs writes it to manifest.json at the repository
// root, which `peck-plugin pack` embeds in the component;
// test/manifest.test.ts fails when the committed file drifts from this.

// Single source of truth for the version: package.json. Bundled in by
// esbuild/vitest (resolveJsonModule) — never hardcode a version string here;
// a manifest that self-reports an old version makes the registry's
// "upgrade available" chip permanent.
import { version as VERSION } from "../package.json";
import { DEFAULT_WRITER_MODEL } from "./types";
import { SCHEMAS } from "./schemas";

export const REPOSITORY = "https://github.com/firestar/peckboard-story-writer";

const DESCRIPTION =
  "Story Writer: a per-project Story tab that runs a setup wizard (what the story is " +
  "about, basics, and — per element: premise, plot outline, setting/world, characters, " +
  "relationships, themes, endings/routes/choices, style rules, banned words — a mode of " +
  "'I write it' / 'AI drafts, I edit' / 'AI generates') and then drives the writing " +
  "pipeline with cards: records -> pilot chapter -> cold read -> cold-read fixes -> owner " +
  "review gate -> chapters in order, each written from the previous chapter's handoff " +
  "(each: write -> cold read -> cold-read fixes) -> " +
  "review passes (structure, character, pacing, line, copyedit, plus AI-tell / echo-word / " +
  "sentence-shape) -> final export. Every cold-read card runs in a FRESH session that sees " +
  "only the chapter text (plus earlier chapters as a player would see them) — never the " +
  "brief, records, cards or other worker output. The dashboard shows each stage's cards, " +
  "worker status, per-chapter progress, character sheets (including first introduction), " +
  "the per-chapter emotion/attitude matrix, who-knows-what, setup/payoff tracking, cold-read " +
  "items and fix status, the choices map, a glossary, and chapter recaps. The owner reviews " +
  "the pilot (and any written chapter) in rounds: notes anchored to lines of the draft, then " +
  "Approve or Request changes — every note goes to a revision card, the writer records how " +
  "each was handled, the redraft is cold-read again and comes back as the next round. Worker " +
  "sessions pull context and push results through story_get_brief, story_get_records, " +
  "story_submit_records, story_submit_chapter, story_update_state, story_add_style_rules, " +
  "story_report_review, story_cold_read_get_text, story_submit_cold_read, " +
  "story_submit_cold_read_fixes and story_submit_owner_review_fixes; the writer (default " +
  "Claude Opus 5.5) and reviewer models " +
  "are configurable below.";

// Inline SVG (lucide "book") for the project tab icon; rendered sandboxed.
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ' +
  'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>' +
  '<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';

/// Every authed route src/http.ts serves (method, path under API).
export const UI_ROUTES: [string, string][] = [
  ["GET", "state"],
  ["GET", "defaults"],
  ["GET", "models"],
  ["POST", "wizard"],
  ["POST", "pipeline/generate"],
  ["POST", "pipeline/start"],
  ["POST", "pipeline/approve"],
  ["POST", "pipeline/feedback"],
  ["POST", "pipeline/retry"],
  ["POST", "pipeline/recreate"],
  ["POST", "models/story"],
  ["GET", "export"],
  ["GET", "cards"],
  ["GET", "chapter"],
  ["POST", "review/note"],
  ["POST", "review/note/update"],
  ["POST", "review/note/delete"],
  ["POST", "review/decide"],
];

export function manifestObject(): any {
  return {
    id: "story-writer",
    name: "Story Writer",
    version: VERSION,
    description: DESCRIPTION,

    // One instance: the pipeline's read-modify-write of the brief / state
    // documents assumes one call at a time (no store leases).
    concurrency: 1,
    // The dashboard state and export assemble every chapter document; leave
    // headroom over the 128 MiB / 15 s defaults.
    memory_mib: 256,
    deadline_secs: 30,

    capabilities: [
      "store", // brief / records / per-chapter docs / pipeline state
      "settings", // writer / chapter writer / reviewer model settings
      "cards", // create, list and advance pipeline cards; card.step.after
      "files-write", // mirror chapters/records into story/
      "models", // model picker in the wizard UI
      "user-authority", // serve the authenticated Story tab data routes
    ],

    hooks: ["mcp.tool.invoke", "http.request.before", "http.request.authed", "card.step.after", "timer.tick"],

    routes: {
      public: [{ method: "GET", path: "/plugin-api/v1/story-writer" }],
      authed: UI_ROUTES.map(([method, p]) => ({ method, path: `/api/plugin-ui/story-writer/${p}` })),
    },

    // The project's "Story" tab — the wizard and pipeline dashboard live here.
    ui: {
      items: [
        {
          kind: "project",
          id: "story-writer",
          label: "Story",
          icon: ICON,
          path: "/plugin-api/v1/story-writer",
        },
      ],
    },
    // SDK 1.0.0 has no `model` setting kind: the model ids are strings
    // (provider:model[@account]); the Story tab has its own model pickers.
    settings: [
      {
        id: "writer_model",
        label: "Writer model",
        description:
          "Default pilot writer: the model (provider:model[@account]) for records, generated " +
          "story elements, the pilot chapter and its cold-read fix / revision cards — and for " +
          "chapters too unless Chapter writer model is set. A story can override it in its " +
          "Story tab. Default: Claude Opus 5.5 — the owner rejected GPT-5.6 Sol's prose on a " +
          "pilot read; judge any writer model by a pilot chapter the owner plays, and switch " +
          "models when a pilot fails, rather than adding more rules.",
        type: "string",
        default: DEFAULT_WRITER_MODEL,
        placeholder: DEFAULT_WRITER_MODEL,
      },
      {
        id: "chapter_writer_model",
        label: "Chapter writer model",
        description:
          "Default chapter writer: the model for chapters 2 onward and their cold-read fix / " +
          "revision cards. Leave blank to use the pilot writer's model. A story can override " +
          "it in its Story tab.",
        type: "string",
        placeholder: "Same as the writer model",
      },
      {
        id: "reviewer_model",
        label: "Reviewer model",
        description:
          "Model id (provider:model[@account]) the pipeline assigns to the structure / " +
          "character / pacing / line / copyedit review-pass cards, and to the cold-read (C1) " +
          "card — always a FRESH session with no story context, only the chapter text.",
        type: "string",
        placeholder: "claude:claude-opus-5-5@<account>",
      },
    ],

    // The agent-facing contract. Workers pull story context through the
    // story_get_* tools and push results through story_submit_* /
    // story_update_state / story_report_review; the plugin stores everything
    // (data_store) and mirrors chapter/record files into story/ under the
    // project (project_files_write). Every input_schema here is the exact
    // schema src/tools.ts validates calls against (src/schemas.ts) — the
    // declared and enforced contracts cannot drift apart.
    mcp_tools: [
      {
        name: "story_get_brief",
        description:
          "Get this story's brief: the setup-wizard answers (title, genre, format, chapter " +
          "count, POV/tense, tone, audience/rating, premise, plot outline, setting/world, " +
          "characters, relationships, themes, endings/routes/choices), its style rules and banned " +
          "words, owner/review feedback, owner review rounds being redrafted, and the pipeline " +
          "state. Call this first in any story-writing or reviewing turn. With no arguments it " +
          "returns a summary under ~20k characters: basics, ALL style rules, banned words, the " +
          "newest feedback, a state summary, and long elements clipped or listed as id + name. " +
          "Fetch what you need in full with sections, e.g. {sections:[\"elements.plot_outline\", " +
          "\"elements.characters\"]}, {sections:[\"feedback\"]}, {sections:[\"owner_reviews\"]}, " +
          "{sections:[\"elements.characters.<id>\"]}. Anything cut is listed under \"truncated\" " +
          "with the call that fetches it; max_chars raises the cap; full:true returns the old " +
          "unsummarized dump (can exceed 100k characters).",
        input_schema: SCHEMAS.story_get_brief,
      },
      {
        name: "story_get_records",
        description:
          "Get the story's living records: character sheets, relationships, who-knows-what " +
          "per route, choices, the setup/payoff list (promise -> progress -> payoff), the " +
          "glossary, per-chapter state (the emotion/attitude matrix), scene-fact sheets, and " +
          "prior chapter recaps. Call before drafting or reviewing a chapter so reactions only " +
          "come from characters who could know. Optionally limit to some sections and/or cap " +
          "chapter-indexed sections to a given chapter.",
        input_schema: SCHEMAS.story_get_records,
      },
      {
        name: "story_submit_records",
        description:
          "Save updated story records after drafting or reviewing a chapter: character " +
          "sheets, relationships, who-knows-what, choices, setup/payoff progress, glossary, " +
          "per-chapter state, scene sheets, or recaps. Pass only the sections that changed; " +
          "items are upsert-merged by identity (id, or term/chapter for glossary/chapter_state/" +
          "recaps) so untouched items and fields are kept.",
        input_schema: SCHEMAS.story_submit_records,
      },
      {
        name: "story_submit_chapter",
        description:
          "Submit a chapter's full text (pilot or any later chapter). Stored and mirrored to " +
          "story/chapters/ in the project repo. Include a short recap, the cumulative continuity " +
          "handoff the next chapter is written from (required on pilot/chapter cards), and any " +
          "records update (who-knows-what, setup/payoff, scene sheets) the chapter caused.",
        input_schema: SCHEMAS.story_submit_chapter,
      },
      {
        name: "story_update_state",
        description:
          "Report progress on a pipeline stage: its status, a short status note for the " +
          "dashboard, and any structured data (e.g. an element draft). `data` is shallow-merged " +
          "into the stored state data: send only the keys you're changing — keys you leave out " +
          "are kept, a key set to null is deleted; replace:true swaps the whole data object. The " +
          "current stage itself is owned by the plugin's stage machine (driven by card.step.after " +
          "/ timer.tick) — this tool never moves it.",
        input_schema: SCHEMAS.story_update_state,
      },
      {
        name: "story_add_style_rules",
        description:
          "Append story-wide style rules to the brief — e.g. the rules an owner review asks " +
          "for. Written directly (not as a draft for approval): the owner's existing rules are " +
          "kept untouched, a rule already present (ignoring case and surrounding whitespace) is " +
          "skipped, and each added rule stores its source (e.g. " +
          "\"story/reviews/chapter-01-owner.md:41\"), your session/card id and a timestamp. The " +
          "owner sees every agent-added rule tagged \"added from <source>\" in the wizard and " +
          "dashboard and can edit or delete it like their own. Every card rendered after the call " +
          "(writing, revision, cold-read fix, review) carries the new rules. Returns {added, " +
          "skipped_duplicates, total}.",
        input_schema: SCHEMAS.story_add_style_rules,
      },
      {
        name: "story_report_review",
        description:
          "Report the result of one review pass on one chapter (structure, character, " +
          "pacing, line, copyedit, ai-tell, echo-word, or sentence-shape). A 'changes_requested' " +
          "verdict's notes are recorded as feedback; an optional 'rule' is additionally " +
          "appended to the story's style rules as a durable owner/review decision.",
        input_schema: SCHEMAS.story_report_review,
      },
      {
        name: "story_cold_read_get_text",
        description:
          "FRESH READER SESSIONS ONLY. Get the player-visible text of one chapter (the pilot " +
          "is chapter 1) plus every earlier chapter as a player would see them — nothing else: " +
          "no brief, no records, no cards, no other worker's output. Never call story_get_brief " +
          "or story_get_records in this session.",
        input_schema: SCHEMAS.story_cold_read_get_text,
      },
      {
        name: "story_submit_cold_read",
        description:
          "FRESH READER SESSIONS ONLY. Submit one chapter's cold read (C1): every point of " +
          "confusion from a single, un-primed read; whether the first three lines establish " +
          "the narrator, their want and the tension; and every character in order of first " +
          "appearance with only what the text said about them.",
        input_schema: SCHEMAS.story_submit_cold_read,
      },
      {
        name: "story_submit_cold_read_fixes",
        description:
          "Record, for a chapter's cold-read report, exactly what changed in the text to fix " +
          "each item (C2: confusion is the text's fault). Every item needs a fix before the " +
          "chapter can advance past cold-read fixing.",
        input_schema: SCHEMAS.story_submit_cold_read_fixes,
      },
      {
        name: "story_submit_owner_review_fixes",
        description:
          "Record, for one owner review round of a chapter, how you handled every note the " +
          "owner left: fixed (what changed in the text), answered (the answer to a question), or " +
          "declined (only when the note conflicts with the brief, the records or an earlier owner " +
          "decision — name the conflict). Every note needs a resolution before the revision card " +
          "counts as done; the owner sees each one in the next round.",
        input_schema: SCHEMAS.story_submit_owner_review_fixes,
      },
    ],
  };
}

/// The manifest as written to manifest.json (two-space indent, trailing
/// newline).
export function manifestJson(): string {
  return JSON.stringify(manifestObject(), null, 2) + "\n";
}
