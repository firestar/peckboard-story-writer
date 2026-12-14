# Story Writer

A PeckBoard plugin: a per-project **Story** tab that runs a setup wizard
(what the story is about; basics; and per element — premise, plot outline,
setting/world, characters, relationships, themes, endings/routes/choices,
style rules, banned words — a mode of *I write it* / *AI drafts, I edit* /
*AI generates*), then drives the writing pipeline with cards: records ->
pilot chapter -> owner review gate -> chapters in order, each handing a
cumulative continuity handoff to the next -> review passes
(structure, character, pacing, line, copyedit, plus AI-tell / echo-word /
sentence-shape) -> final export.

Worker sessions pull context and push results through eleven MCP tools —
`story_get_brief`, `story_get_records`, `story_submit_records`,
`story_submit_chapter`, `story_update_state`, `story_add_style_rules`,
`story_report_review`, the cold-read trio `story_cold_read_get_text` /
`story_submit_cold_read` / `story_submit_cold_read_fixes`, and
`story_submit_owner_review_fixes` (see [Worker tools](#worker-tools)) — and
the plugin stores everything (capability `store`) and mirrors chapters into
the project's `story/` folder (`files-write`).

A WebAssembly component for the PeckBoard plugin contract
`peckboard:plugin@1.0.0` (plugin SDK 1.0.0, QuickJS backend). Requires
PeckBoard 0.2.0 or later; 0.1.x releases of this plugin (Extism) do not run
on 0.2.0.

## Build

```sh
# once: the SDK's packing tool, from the same tag as the npm SDK
cargo install --locked --git https://github.com/PeckBoard/peckboard \
  --tag plugin-sdk-v1.0.0 peckboard-plugin-tool --root .tooling
npm ci
bash build.sh        # -> dist/story-writer.wasm, packed and checked
```

`esbuild.mjs` generates the page bundle and the lessons constant
(`src/generated/`, not committed) and `manifest.json` (committed) from
`src/manifest.ts`; `peck-plugin-build` then bundles `src/index.ts`,
componentizes it and packs it with the manifest. `npm test` runs
`node esbuild.mjs && vitest run`; `test/manifest.test.ts` fails when the
committed `manifest.json` is stale (`npm run manifest` rewrites it).

Smoke test on a scratch PeckBoard (needs a PeckBoard checkout for the
harness and a 0.2.x binary):

```sh
node <peckboard>/scripts/plugin-smoke.mjs <peckboard binary> dist/story-writer.wasm scripts/plugin-smoke/story-writer.json
```

## Capabilities

| Capability | Why |
| --- | --- |
| `store` | brief, records, per-chapter documents, pipeline state |
| `settings` | the writer / chapter writer / reviewer model settings |
| `cards` | create, list and advance the pipeline's cards; the `card.step.after` hook |
| `files-write` | mirror chapters and records into the project's `story/` folder |
| `models` | the model pickers in the Story tab |
| `user-authority` | serve the Story tab's authenticated data routes |

Hooks: `mcp.tool.invoke`, `http.request.before`, `http.request.authed`,
`card.step.after`, `timer.tick`. An operator may grant less; a call the
grant refuses fails with a `denied: …` error (e.g. without `models` the
model list route answers 400, while the rest of the Story tab still works).

## Install from the registry

Releases are listed in the [PeckBoard/creative-flows](https://github.com/PeckBoard/creative-flows)
registry (`registry-v2.json`).

1. **Settings -> Plugin Registry**, **Repositories** tab: add
   `PeckBoard/creative-flows`. A repository added before PeckBoard 0.2.0
   points at the old `registry.json` and shows **Old format**: remove it and
   add `PeckBoard/creative-flows` again.
2. **Browse** tab: Story Writer -> **Install** (PeckBoard checks the
   download against the registry's sha256).
3. Review and grant the requested capabilities. A plugin is inert until
   granted.
4. Open a project's board, click the **⋯** project menu next to
   **Add Card**, and choose **Story**. Reload the page once if the item
   isn't there yet.
5. Optionally set the `writer_model` / `reviewer_model` settings (below).

## Settings

| Key | Description |
| --- | --- |
| `writer_model` | Default pilot writer: records, generated story elements, the pilot chapter and its cold-read fix / revision cards — and chapters too unless `chapter_writer_model` is set. Default: Claude Opus 5.5 (`claude:claude-opus-5-5@acc_00efb018b53b417996c3ec27f7ecc333`). |
| `chapter_writer_model` | Default chapter writer: chapters 2 onward and their cold-read fix / revision cards. Blank = the pilot writer's model. |
| `reviewer_model` | Model assigned to the review-pass cards and the cold-read (C1) card. Blank = the board's default model. |

All three are text fields holding a model id (`provider:model[@account]`):
plugin SDK 1.0.0 has no `model` setting kind, so Settings -> Plugins shows a
plain input instead of the 0.1.x model picker. The Story tab's own pickers
(below) still list the catalog.
### Per-story writer models

Each story can override the two writer settings in its Story tab: **Writer models** on the
dashboard, or *Who writes and reviews* on the setup's Style rules step. A story's model for a card
is chosen in this order:

- Pilot writer: the story's pick -> `writer_model` -> Claude Opus 5.5.
- Chapter writer: the story's pick -> `chapter_writer_model` -> the pilot writer's model.

A change applies to cards created afterwards; open cards keep their model until **Recreate
cards…** replaces them. The pickers list the thinking-capable models PeckBoard offers plugins; any
other id can be typed in (it's flagged "Not in catalog").

The owner rejected GPT-5.6 Sol's prose. Judge any writer model by a pilot chapter the owner
actually plays; switch models when a pilot fails rather than adding more rules.
## Worker tools

Every tool is project-scoped and open to worker sessions; inputs are validated
against `src/schemas.ts` (the same schemas the manifest declares).

| Tool | Params | Does |
| --- | --- | --- |
| `story_get_brief` | `sections?: string[]`, `max_chars?: integer` (5000–250000, default 20000), `full?: boolean` | No args: a summary under ~20k chars — basics, **all** style rules, banned words, the newest 8 feedback entries (clipped), owner review rounds without their notes, the state with `data` keys only, long elements clipped and characters/relationships/endings as id + name, plus a `hint`. `sections` returns those in full: `basics`, `rules` (+ `rule_sources`), `banned_words` (+ built-in list), `feedback`, `owner_reviews`, `state`, `elements`, `lesson_overrides`, `elements.<element>` (`premise`, `plot_outline`, `setting`, `characters`, `relationships`, `themes`, `endings`, `style_rules`, `banned_words`), or one item `elements.characters.<id>` / `elements.relationships.<id>` / `elements.endings.<id>`. Unknown names error with the valid list. Anything cut to fit `max_chars` is listed under `truncated: [{section, note, fetch}]` with the exact call that gets it. `full: true` is the old unsummarized dump (100k+ chars on a real story — the harness spills that to a file sandboxed workers can't read). |
| `story_get_records` | `sections?: RecordSection[]`, `chapter?: integer` | Living records, optionally some sections / chapter-capped. |
| `story_submit_records` | `records: {<section>: item[]}` | Upsert-merge by identity. |
| `story_submit_chapter` | `chapter`, `markdown`, `recap?`, `handoff?`, `records?`, `unit?` | Store a chapter (new revision); `unit` binds it to its card. `handoff` (required for a pilot/chapter card to complete) is the cumulative continuity note for the next chapter — stored in `records.handoffs` and `story/handoffs.md`. |
| `story_update_state` | `stage?`, `status?`, `note?`, `data?: object`, `replace?: boolean` | Per-stage status/note. `data` **shallow-merges** into `state.data`: keys you leave out are kept, a key set to `null` is deleted; `replace: true` swaps `state.data` wholesale. |
| `story_add_style_rules` | `rules: string[]` (1–20, each ≤ 2000 chars), `source: string`, `card_id?: string` | Append story-wide style rules (see below). Returns `{added, skipped_duplicates, total}`. |
| `story_report_review` | `chapter`, `pass`, `verdict`, `notes`, `rule?` | One review pass's verdict; `rule` is appended to the style rules. |
| `story_cold_read_get_text` | `chapter` | FRESH sessions only: the chapter + chapters 1..N−1. |
| `story_submit_cold_read` | `chapter`, `items`, `first_three_lines?`, `characters` | FRESH sessions only: the cold-read report. |
| `story_submit_cold_read_fixes` | `chapter`, `fixes: [{item, fix}]` | item → fix for every cold-read item. |
| `story_submit_owner_review_fixes` | `chapter`, `round`, `resolutions: [{note, action, how}]` | How each owner note was handled. |

`story_add_style_rules` writes straight into the brief's style rules — no
`draft_*` proposal step. Decision (delegated by the owner, 2026-10-25):
these rules come from the owner's own review notes, and a proposal step
just stalled the cards waiting for them (VN2: four cards in a row). The
owner's existing rules are never touched; a rule already present after
trimming and ignoring case is skipped. Each added rule's provenance
(`source` such as `story/reviews/chapter-01-owner.md:41`, the calling
session id, the optional `card_id`, and a timestamp) is kept in
`brief.rule_sources`. Owner control: the wizard's style-rules step and the
dashboard's rules panel tag each such rule **Added from <source>**, and the
owner edits or deletes it like their own — the story's rule list stays
editable in the setup view even after the pipeline has started. A rule the
owner rewrites or deletes loses its tag. A wizard save of the rule list is
a 3-way merge (`style_rules_base` = the server list the owner's edit
started from): a rule a worker added while the owner's edit was unsaved,
in flight or waiting for Retry is kept, with its tag. New rules reach every card
rendered after the call (writing, revision, cold-read fix, owner-review
revision, review), the same way owner rules do. Size guard: the store
chunks any doc past 240 KiB, so the brief can't hit the host's 256 KiB
put limit; on top of that a call is capped at 20 rules of ≤ 2000 chars and
the whole rule list at 60,000 chars (an over-cap call fails and writes
nothing).
## Prompt pack

`src/prompts/` compiles the built-in writing craft into card templates:

- `docs/writing-lessons.md` is vendored from `content/writing-lessons.md` in
  [`firestar/visualnovel`](https://github.com/firestar/visualnovel) (branch
  `main`). Re-vendor it with:
  `gh api repos/firestar/visualnovel/contents/content/writing-lessons.md?ref=main --jq '.content' | base64 -d > docs/writing-lessons.md`.
  `esbuild.mjs` (stage 0) embeds it into `src/generated/lessons.ts` at build
  time — never committed, never read from disk at runtime.
- `src/prompts/lessons.ts` parses the doc into named sections (`process`,
  `memory.*`, `craft.*`, `research.*` / `research.1`..`research.36` /
  `owner.A`..`owner.E`, `style.*`, `english.*`, `choices`, `system-voice`,
  `mechanical`, `card-template`). An unmapped heading throws, so re-vendoring
  a changed doc fails loudly instead of silently dropping a section.
- `src/prompts/lessons.ts` also parses `## 1D` (introductions, openings, the reader's point of
  view) into `reader.*` ids — `reader.intro`, named subsections (`reader.openings`,
  `reader.checking`, ...) and coded items (`reader.O1`..`reader.X1`, `reader.K1`..`reader.K10`,
  `reader.M1`..`reader.M2`, `reader.C1`..`reader.C3`, `reader.V1`..`reader.V2`, `reader.X2`).
- `src/prompts/coldRead.ts` has the two cold-read templates, deliberately outside the
  `StageKind`/`renderCard` dispatcher: `renderColdReadCard` (a FRESH reviewer — no brief, no
  records, no rules, no feedback; only the chapter text via `story_cold_read_get_text`) and
  `renderColdReadFixCard` (the writer, with full context, fixing every item and recording
  item→fix). Wiring these into the live pipeline per chapter is SW-9.
- `src/prompts/contract.ts` has the "pull context / push results through
  story_* tools" text each card gets, per stage. Generate cards push their
  draft as `story_update_state {stage:"setup", data:{"draft_<element>": value}}`
  (`draftKey()`): one top-level key per element because `data` is
  shallow-merged.
- `src/prompts/templates.ts` renders one card per stage (`renderCard`):
  records, pilot, chapter N, each review pass (structure, character, pacing,
  line, copyedit, ai-tell, echo-word, sentence-shape), a revision from
  feedback, and an AI-generate-element draft. Each card gets the brief, owner
  feedback (budgeted to stay under the 48,000-char description cap, newest
  first), the story's rule/banned-word overrides, the tools contract, and
  only the lessons relevant to that stage — VN-only sections (choices,
  sprites/backgrounds, routes) are dropped for a prose-novel brief.
- `promptPack()` renders the whole default style guide (for `story_get_brief`)
  followed by the story's rules and banned words.
- Per-story overrides: pass `overrides: {"<lesson id>": "replacement text"}`
  (empty string omits the section) to `renderCard`/`renderLessons`/
  `promptPack`. An override on a sub-section (`english.conciseness`) also
  applies inside a card that embeds its whole parent (`english`). The
  wizard stores them as `brief.lesson_overrides`; the pipeline passes them
  to every card it renders.

## Setup wizard (Story tab)

`page/` is the sandboxed Story tab (vanilla JS, bundled by `esbuild.mjs`
stage 1): `bridge.js` (postMessage fetch bridge + `plugin-ui-event`
refresh; GETs are re-posted with backoff because a cold-loaded frame can
run before the host attaches its listener), `model.js` (pure catalogs,
normalizers, merge/gate logic — unit-tested), `wizard.js` (the wizard),
`dash-model.js` + `dashboard.js` (the pipeline dashboard, below),
`main.js` (theme + routing: wizard while the stage is `setup`, the
dashboard after, setup read-only from there), `style.js` (PeckBoard's
light/dark tokens, `?theme=` or `prefers-color-scheme`).

- Steps: story idea -> basics (title; genre, format, POV, tense, tone,
  audience, rating as dropdowns, "Other…" where a custom value makes
  sense; chapter count 1-40) -> who writes what (per element: *I write it*
  / *AI drafts, I edit* / *AI generates*) -> one step per element ->
  review & start.
- Characters: full sheets (role, personality, values/fears/flaws, want vs
  need, lie/wound/ghost, one speech habit, initial emotion, a starting
  attitude + reason toward every other character, what they know).
  Relationships pick both sides from the character list; AI drafts that
  refer to characters by name are matched; a name that isn't in the cast
  is flagged in the dropdown and with a note under the row.
- Style rules: the built-in style guide, grouped (voice and style; the
  §1D introductions and reader's-point-of-view rules — introduce every
  character, openings and banned openers, what the reader knows, mystery vs
  confusion, checking from the reader's side, don't state the obvious,
  stating feelings, and for VN the visual-novel rules — flagged *New*;
  English quality; and for VN the choice-label and system-voice sections),
  each with Edit / Turn off / Reset (`lesson_overrides`), plus the story's
  own rule list. The step also shows which models the cards run on (writer
  default: Claude Opus 5.5; judge it by the pilot and switch models in the
  plugin settings when a pilot fails). Banned words: the built-in list plus
  the story's own.
- AI elements: "Draft/Generate with AI" (or "Send N to the AI" on the
  review step) queues `/pipeline/generate`; the element locks while its
  card runs, the draft lands live, the owner edits and approves it. A card
  closed as won't-do shows "AI card closed" with Try again.
- Edits autosave (debounced) as partial `POST /wizard` updates of only the
  touched fields; the server (`src/wizard.ts`) validates and merges them,
  ignores edits to an element whose AI card is running, never lets the page
  set `awaiting_ai`, and resets a stale `awaiting_ai` on the owner's next
  edit. Live refreshes merge the server copy without clobbering unsaved
  typing or moving focus.
- `GET .../defaults` supplies the starting brief, the editable style
  guide (each entry with its `group` and the date it was `added`), the
  built-in banned words, the chapter cap, and `models` (writer / reviewer:
  id, display name, whether it's the default).
- Validation: an out-of-range or non-integer chapter count is marked on
  the field (`aria-invalid` + an alert) and never saved — the typed value
  and its error survive re-renders, and the save indicator reads "Fix the
  marked field to save it" until it's fixed. Review & start lists every
  blocker as a link to its step and keeps **Start pipeline…** disabled
  until none are left.
- Once the pipeline has started, format and chapter count are fixed:
  `POST /wizard` answers 409 if either changes. A tab that missed the start
  (started from another tab or device) gets that 409 on its next save, or
  "pipeline already started" on Start, and reloads into the pipeline view
  with a notice instead of offering a retry that can't succeed.

Screenshots (Playwright, local PeckBoard with the plugin installed):
[story idea](docs/screenshots/wizard-story-idea.png),
[basics with a chapter-count error](docs/screenshots/wizard-basics-chapter-error.png),
[who writes what](docs/screenshots/wizard-who-writes-what.png),
[premise AI draft to review](docs/screenshots/wizard-premise-ai-draft.png),
[characters](docs/screenshots/wizard-characters.png),
[relationships naming someone not in the cast](docs/screenshots/wizard-relationships-missing-character.png),
[style rules with an edited section](docs/screenshots/wizard-style-rules.png),
[review blockers](docs/screenshots/wizard-review-blockers.png),
[start confirmation](docs/screenshots/wizard-start-confirm.png),
[a stale tab after the 409](docs/screenshots/wizard-stale-tab-409.png),
[read-only setup after start](docs/screenshots/wizard-setup-read-only.png),
[dark theme at 420 px](docs/screenshots/wizard-dark-mobile.png);
SW-10: [models + grouped style guide](docs/screenshots/wizard-style-rules-models.png),
[§1D reader rules](docs/screenshots/wizard-style-rules-reader-pov.png),
[don't state the obvious](docs/screenshots/wizard-style-rules-obvious.png),
[the same in dark](docs/screenshots/wizard-dark-style-rules-obvious.png),
[review with the writer model](docs/screenshots/wizard-review-models.png);
SW-16: [agent-added rules, tagged and editable after start](docs/screenshots/wizard-style-rules-agent-added.png),
[after the owner deleted one and rewrote one](docs/screenshots/wizard-style-rules-agent-edited.png),
[dark at 420 px](docs/screenshots/wizard-dark-mobile-style-rules-agent.png).

## Pipeline dashboard (Story tab, once started)

`page/dashboard.js` renders the live pipeline; every derivation (stage
status, worker status, grid cells, record tables) lives in
`page/dash-model.js` and is unit-tested (`test/dashModel.test.ts`).

- Header: title, format / chapters / genre / POV, a live indicator,
  **Export** (downloads every written chapter as one Markdown file via
  `GET .../export`) and **View setup** (the wizard, read-only). Stat tiles:
  stage, chapters written, review passes done, cards with a worker right
  now, and your review (notes sent, notes not sent yet, redrafts running).
- Owner gate: while the stage is `pilot_review` a banner shows the round
  ("Waiting on you · round 2", notes not sent yet, earlier rounds) and
  offers **Read & review pilot**, **Request changes** and **Approve pilot…**
  (confirm step; disabled while a redraft runs, and while the round has
  notes not sent — send or delete them first) and notes what the pilot's
  cold read found. After a
  request the banner follows the redraft — the writer working through
  your notes, then the fresh cold read of the redraft — with the session
  link (or **Retry** if a card failed), until the redraft comes back as
  the next round. Before that — pilot written, cold read or its fixes
  still open — the gate shows the pilot as *not ready*: readable, with a
  link to the cold-read report and a fixed / total meter, but not
  approvable. Failed cards get a banner with **Retry** / **Retry all**
  (`/pipeline/retry`); a finished story gets **Download manuscript**.
- Stage timeline: Records -> Pilot chapter -> Cold read -> Cold-read fix ->
  Your review -> Chapters -> Review passes -> Final, each with its status
  and progress (the pilot's cold read and fixes are their own steps; a
  later chapter's sit with Chapters). Picking a stage lists its cards: the
  work, the board card (title + step), the worker status (queued / waiting
  for a worker / working / blocked / done / failed / card missing),
  **Open session** (posts `plugin-ui-open-session` so PeckBoard opens the
  worker's session tab) and **Retry**. Redrafts from your review are
  listed under "Your review"; review-pass revisions under "Review
  passes".
- Chapter grid: one row per chapter, a cell for the draft, the cold read
  (Read: reading / nothing found / N items found) and its fixes (Fixes: k
  of N fixed), and each of the eight review passes (status icon + label +
  tooltip, never colour alone), plus revising / your review (notes not
  sent, redrafting, approved). Any cell or
  chapter opens the reader.
- Chapter reader (side drawer): Text (`GET .../chapter?n=N`, rendered
  from a safe Markdown subset as DOM, every block carrying its source line
  range), Cold read, Reviews (every round's verdict and notes), Scenes
  (scene-fact sheets with their unexplained names), and Your review.
  Esc closes, Tab is trapped, prev/next chapter buttons.
- Owner review (SW-12), the same way PeckBoard's Review page annotates
  documents: on a reviewable chapter (the pilot at the gate, or any
  written chapter whose cold read cleared) click a paragraph, press Enter
  on it, or select a phrase (across paragraphs too) to open a popover with
  **Comment**, **Suggest edit**, **Mark wrong**, **Expand** and
  **Shorten**, then the note's text. Notes show under their paragraph
  (pin + tint), editable and deletable until you decide. The footer counts
  the round's notes and offers **Request changes** (an optional overall
  note, added to the story's rules unless unticked) and **Approve** (the
  pilot's gate approval, or Approve chapter). Your review lists every
  round, newest first: draft revision, status, every note with the
  writer's resolution (fixed / answered / declined + how), the overall
  note. On a phone the popover is a bottom sheet. The plugin can't reach
  PeckBoard's own Review page yet; `docs/host-review-api.md` is the host
  change (SW-13) that lets a later card (SW-14) move note-taking there on
  the same round model.
- Cold-read viewer (drawer tab, and the Cold reads records tab with a
  per-chapter overview): confusion items and over-explained / obvious lines
  counted apart (clickable tiles), a category dropdown (every category) and
  an open / fixed filter; per item its category, the quoted line, where it
  is, the reader's note, and the fix recorded for it (for an obvious line:
  cut, or replaced with the feeling); the first-three-lines check
  (narrator / want / tension / clear); the characters in order of first
  appearance with what the text had said, flagging names with no
  character sheet; reader's and writer's session links.
- Story records tabs: Characters (full sheets, each with its first
  introduction — chapter, scene and the exact line — or "not introduced
  yet", attitudes toward the others, what they know), Cold reads,
  Emotions & attitudes (emotion per character per chapter; an attitude
  matrix as of any chapter, carried forward from the sheets, changes
  highlighted), Who knows what (facts x characters, per route, as of any
  chapter), Unexplained names (C3: per scene, each name / term / rule
  answered — where — or unanswered for how many chapters; a scene over the
  cap of 3 or a question unanswered 2+ chapters later is flagged), Setups
  & payoffs (promise -> progress -> payoff, filter by status), Choices map
  (VN: choices per chapter with their consequences, routes/endings and the
  options that lead there), Glossary (search), Recaps, and Rules &
  feedback (story rules traced to setup / owner feedback / review, edits
  and switched-off sections of the built-in style guide, banned words, the
  full feedback history with each revision's status).
- Live: store writes arrive as `plugin-ui-event` and refetch `/state`;
  the board's side of each card (step, blocked, worker session) comes from
  `GET .../cards` — kept off `/state` because `list_cards` returns every
  card with its full description — polled every 20 s while the tab is
  visible and work is open, and soon after any unit changes. Renders keep
  focus, caret, scroll and the reader's place.

## Pipeline engine

`src/pipeline.ts` drives the stage machine: setup -> records -> pilot ->
pilot_review -> chapters -> review -> final. It owns one `EngineState` doc
per project (collection `"engine"`), keyed by stable unit ids (`"records"`,
`"chapter:3"`, `"review:2:line"`, ...) each mapped to at most one open board
card — the engine never creates a second card for the same id; a retry
resets the unit in place (new attempt, same id) rather than minting a new
one, and a card whose creation call succeeded but whose id got lost before
it was persisted (the run's write-ahead `in_flight` flag is still set) is
recovered by matching a hidden `story-writer:unit=...` marker in the
card's own description.

- The engine owns the top-level pipeline `stage` (mirrored into the
  `state` doc for the dashboard); `story_update_state` only records
  per-stage status/notes and merges `data` (the generate stage reads and
  then drops its own `draft_<element>` key; nothing relies on a wholesale
  replace).
- `card.step.after` re-runs the engine when one of its cards reaches
  `done`/`wont_do`, reconciling from the event payload alone; `timer.tick`
  is the safety net, sweeping unfinished projects round-robin (from a small
  `engine_index` doc) until a 1 s deadline and resuming after the last one
  on the next tick, and re-listing a project's cards at most every 10
  minutes (`list_cards` returns every card with its full description).
- Chapter cards (2..N) are created blocked as soon as the pilot starts,
  so they're visible before the owner approves it. Stories are capped at
  40 chapters so each per-project doc stays under core's 256 KiB limit.
- Chapters are written strictly in order: approving the pilot unblocks
  chapter 2 only, and chapter N is unblocked only once chapter N−1's card
  is done, its cold read (and fix) cleared, and no owner redraft of it is
  in flight. At that moment the card is re-rendered with chapter N−1's
  handoff embedded. Every pilot/chapter card must submit a cumulative
  `handoff` (causal chain, consequences still in play, relationships now
  and why, open threads — every earlier item carried forward, resolved ones
  marked rather than dropped); a card finished without one fails. Review,
  revision and cold-read-fix cards resubmit the handoff when their edits
  change events. Cold reads run in the same order, so the fresh reader
  gets every earlier chapter in its final text (C1).
- Known gap: an owner redraft of chapter K after later chapters were
  written doesn't re-write chapters K+1.. or their handoffs.
- `POST .../pipeline/{generate,start,approve,feedback,retry}` and
  `GET .../export` (src/http.ts) are the owner/wizard actions: queue
  AI-generate-element cards, start the pipeline (gated on every
  draft/generate element being owner-approved), approve the pilot (starts
  chapter 2; the rest follow in order), leave free-text feedback on the pilot or any
  chapter (the fallback: an overall note with no line notes, appended to
  style_rules — same redraft loop as below), retry a failed unit, and
  assemble the final manuscript. A request the current stage doesn't allow
  (approve before pilot_review, with a pilot revision open or a redraft
  running, a second start, ...) answers 409.
- Owner review rounds (`owner_reviews` docs, `src/ownerReview.ts`):
  `POST .../review/note {chapter, kind, start_line, end_line, quote, body}`,
  `.../review/note/update`, `.../review/note/delete` and
  `.../review/decide {chapter, decision: approve|changes, summary?, add_to_rules?}`.
  A chapter is reviewable from the gate on once written and its cold read
  cleared. "changes" turns every note into one feedback entry and a
  `revision:owner:<chapter>:<round>` card that lists each note (id, kind,
  lines, quote, text) and tells the writer to address every one and record
  how with `story_submit_owner_review_fixes` (fixed / answered / declined
  with the conflict named); the card only counts as done once every note
  has a resolution and (unless every note was only answered or declined)
  the chapter has a newer draft. Then the chapter's cold read and fixes
  re-run on the redraft (in chapter order during the chapter stage), and
  once they clear the round closes as redrafted and the next round opens
  on the new draft. The chapter stage waits for pending redrafts. Rounds
  are mirrored to `story/reviews/chapter-NN-owner.md`.
- No pass on a draft that's being replaced (SW-15): approving (gate or
  chapter) answers 409 while the open round still has notes — send them
  (Request changes) or delete them first, so a note never sits on an
  approved draft with no writer acting on it. While a chapter's redraft is
  owed, `story_cold_read_get_text` / `story_submit_cold_read` /
  `story_submit_cold_read_fixes` refuse it, and `story_report_review`
  refuses until the redraft's cold read cleared. In the chapter stage a
  chapter being redrafted doesn't count as cleared, so later chapters'
  cold reads wait (C1). In the review stage its passes hold, then restart
  from structure on the new text with fresh cards.
- Chapter text is bound to its card: writers pass `unit` (the
  `story-writer:unit=<id>#<attempt>` stamp at the end of their card) to
  `story_submit_chapter`. A named unit must be the chapter's, current
  (same attempt, still open) and not left stale by a redraft restart.
  While an owner redraft is unsettled, `unit` is required and only the
  `revision:owner:N:R` card — then the redraft's own cold-read fix card —
  may change the text; a review-revision or fix card already running when
  the owner requested changes is refused and told to stop, so it can't
  overwrite the redraft or pass for it. (Chosen over blocking those cards
  with `peckboard_update_card`: the host can't tell a tool which card is
  calling, and a blocked flag doesn't reach a worker mid-run.)
- Each review pass allows up to `MAX_REVIEW_ROUNDS` (2) attempts
  (`changes_requested` -> a revision card -> the same pass again) before
  moving on regardless, so one stubborn pass can't stall a chapter forever.
- Every run is budgeted (a 1.2 s wall-clock deadline plus a
  max-creates-per-call cap) so one hook call stays inside core's 2 s
  default call budget; whatever doesn't fit resumes on the next event or
  tick.

## Status

This is the scaffold (SW-1), the data model, chunked store and worker MCP
tools (SW-2), the prompt pack (SW-3), the pipeline stage machine (SW-4),
the setup wizard (SW-5), the pipeline dashboard (SW-6), the 2026-10-23
lessons (SW-8), the cold-read stage (SW-9) and its dashboard / wizard side
(SW-10), and owner review rounds (SW-12): manifest, hook/tool dispatch, the story_* tools, the
writing-lessons prompt pack with per-stage card templates, the card-driven
pipeline engine, and the Story tab's wizard and live dashboard described
above. Screenshots (Playwright, local PeckBoard with the plugin installed)
are `docs/screenshots/wizard-*.png` (listed under Setup wizard) and
`docs/screenshots/dashboard-*.png` — e.g.
[the owner gate](docs/screenshots/dashboard-pilot-gate.png),
[the chapter grid](docs/screenshots/dashboard-chapter-grid.png),
[who knows what](docs/screenshots/dashboard-who-knows-what.png),
[dark theme](docs/screenshots/dashboard-dark.png); cold reads (SW-10):
[reading](docs/screenshots/dashboard-cold-read-reading.png),
[gate not ready while fixes run](docs/screenshots/dashboard-gate-not-ready-fixing.png),
[the cold-read report](docs/screenshots/dashboard-cold-read-report.png),
[over-explained filter](docs/screenshots/dashboard-cold-read-obvious-filter.png),
[gate ready, all fixed](docs/screenshots/dashboard-gate-ready-cold-clear.png),
[Cold reads tab](docs/screenshots/dashboard-records-cold-reads.png),
[first introductions](docs/screenshots/dashboard-characters-first-intro.png),
[unexplained names, flagged](docs/screenshots/dashboard-unexplained-flagged.png),
[chapter cold reads](docs/screenshots/dashboard-chapters-cold-reads.png),
[grid](docs/screenshots/dashboard-chapter-grid-cold-read.png),
[dark](docs/screenshots/dashboard-dark-cold-read-report.png),
[dark at 420 px](docs/screenshots/dashboard-dark-mobile-cold-read.png);
owner review (SW-12): [gate, round 1](docs/screenshots/review-gate-round-1.png),
[the note popover](docs/screenshots/review-popover-verbs.png),
[writing a note](docs/screenshots/review-popover-editor.png),
[notes under their paragraphs](docs/screenshots/review-notes-inline.png),
[round 1 open](docs/screenshots/review-tab-round-1-open.png),
[request changes](docs/screenshots/review-request-changes-form.png),
[redraft: writer](docs/screenshots/review-gate-redraft-writing.png),
[redraft: cold read](docs/screenshots/review-gate-redraft-cold-read.png),
[gate, round 2](docs/screenshots/review-gate-round-2.png),
[round history](docs/screenshots/review-tab-rounds-history.png),
[grid: approved](docs/screenshots/review-grid-approved.png),
[dark at 420 px, bottom sheet](docs/screenshots/review-dark-mobile-sheet.png),
[dark rounds](docs/screenshots/review-dark-rounds.png);
approve waits for unsent notes (SW-15): [gate](docs/screenshots/review-gate-unsent-notes.png),
[pilot drawer](docs/screenshots/review-drawer-approve-held.png),
[Approve chapter](docs/screenshots/review-chapter-approve-held.png);
agent-added style rules (SW-16): [dashboard rules panel](docs/screenshots/dashboard-rules-agent-added.png).
