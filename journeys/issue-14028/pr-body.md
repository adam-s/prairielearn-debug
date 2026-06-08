Removes the dead v1 AI-question-generation context-embeddings store.

Closes part of https://github.com/PrairieLearn/PrairieLearn/issues/14028 (the embeddings store; see "Follow-ups" for the rest).

## Why

v2 agentic question generation (#13122) builds context from disk via `context-parsers/` and persists chat turns to `ai_question_generation_messages`. The old pgvector store it replaced, `question_generation_context_embeddings`, is still around but **write-only**: there is no query anywhere that reads embeddings back for retrieval (no `embedding <=>` / cosine / nearest-neighbour lookup in the codebase). Its only entry point is the admin "Resync context documents" button, which just refills a table nothing consumes.

## What changed (7 files, +1 / −252)

- Drop the `question_generation_context_embeddings` table — new `__drop` migration (`20260528170327_question_generation_context_embeddings__drop.sql`); the original create migration (`20240603160336_vector_store.sql`) is left intact.
- Delete `ee/lib/contextEmbeddings.ts` and `contextEmbeddings.sql`.
- Remove the "Resync context documents" admin button and its `sync_context_documents` action (the sole caller of `syncContextDocuments`), plus the now-unused `isEnterprise` import and the now-orphaned `<hr />` separator on that card.
- Remove `QuestionGenerationContextEmbeddingSchema` and the table's `TableNames` entry from `db-types.ts`, and delete the `database/tables/question_generation_context_embeddings.pg` snapshot.

The LLM admin card, the dev-only "Benchmark question generation" action, `aiQuestionGeneration.ts`, `context-parsers/`, and the AI config keys all stay — they are part of the live v2 flow.

## Before / after (Administrator → Settings, LLM card)

| Before (Resync button present) | After (Resync gone; Benchmark stays in dev mode) |
|---|---|
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14028/evidence-assets/14028-llm-card-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14028/evidence-assets/14028-llm-card-after.png) |

Captured live (enterprise + dummy AI config so `showAiSettings` renders), logged in as a site administrator at `/pl/administrator/settings`. Removing the button left a dangling `<hr />` at the top of the card body (it used to separate the button from the dev-mode Benchmark section); that separator is removed too so the card stays clean.

## Correctness

Before — the only code that touched the table (an admin write path):

```ts
// administratorSettings.ts
} else if (req.body.__action === 'sync_context_documents' && isEnterprise()) {
  if (!config.aiQuestionGenerationOpenAiApiKey || !config.aiQuestionGenerationOpenAiOrganization) {
    throw new error.HttpStatusError(403, 'Not implemented (feature not available)');
  }
  const openai = createOpenAI({
    apiKey: config.aiQuestionGenerationOpenAiApiKey,
    organization: config.aiQuestionGenerationOpenAiOrganization,
  });
  const { syncContextDocuments } = await import('../../ee/lib/contextEmbeddings.js');
  const jobSequenceId = await syncContextDocuments(
    openai.embeddingModel('text-embedding-3-small'),
    res.locals.authn_user.id,
  );
  res.redirect('/pl/administrator/jobSequence/' + jobSequenceId);
}
```

After: the branch, the button, the `<hr />`, and the embeddings module are gone.

Why it's correct: the table was never read, so deleting it and its sole writer changes no generation behavior — v2 reads context from disk, not from this store.

Blast radius (every consumer of the removed symbols, traced):

- `syncContextDocuments` — one caller, the deleted admin action.
- `QuestionGenerationContextEmbeddingSchema` — one reference, inside the deleted `contextEmbeddings.ts`.
- `question_generation_context_embeddings` table — no inbound foreign keys, and no SELECT/retrieval query in the repo; only the deleted insert/check/delete blocks. A whole-repo grep for the table and the removed symbols (`contextEmbeddings`, `syncContextDocuments`, `QuestionGenerationContextEmbedding`, `sync_context_documents`) returns only the original create migration and the new drop migration.
- `isEnterprise` on the settings page — used only by the deleted branch (`createOpenAI` stays for the benchmark action).
- No test references the table, the module, or the button, so nothing encodes the old behavior.

`tsgo -p apps/prairielearn --noEmit` and ESLint on the edited files are both clean — the compiler confirms the removal left no dangling consumer (including the removed `isEnterprise` import).

## Tests (run in a live container at the issue's base commit)

- `apps/prairielearn/src/tests/database.test.ts` — schema-vs-`database/` diff stays green (2 tests passed). The table is dropped by the migration and the `.pg` snapshot is deleted in sync.
- `apps/prairielearn/src/lib/db-types.test.ts` — `TableNames` vs live DB stays green (1 test passed). The entry is removed.

These two gates pass only if the migration + `.pg` deletion + `db-types.ts` edit are mutually consistent. The drop migration was confirmed applied in the running DB (`to_regclass('question_generation_context_embeddings')` is NULL; the migration row is recorded), and the `pgvector` extension is still present (intentionally — see follow-ups).

No performance test: the change is a table drop plus removal of dead code. It is a DROP of an unreferenced table — grep confirms zero readers, the table has no inbound FKs, and no surviving query references it — so there is no query plan or timing delta to measure.

## Follow-ups (out of scope, intentionally)

- `ai_question_generation_prompts` + `enum_ai_question_generation_prompt_type` are still written and read by the live v2 draft editor (`instructorAiGenerateDraftEditor.ts`, `instructorAiGenerateDrafts.ts`), so removing them needs a behavioral change, not a drop. (The issue also raises whether to preserve historical prompt data first.)
- Removing the `pgvector` extension affects CI runner images, the native-install scripts, and docs — better as a separate PR now that the only table using `vector` is gone.
