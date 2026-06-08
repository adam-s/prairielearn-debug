Remove the dead v1 AI-question-generation context-embeddings store.

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/14028

v2 agentic question generation (#13122) builds context directly from disk and stores chat turns in `ai_question_generation_messages`. The old pgvector embeddings store it replaced is still present but is write-only — nothing ever reads it for retrieval (no cosine / nearest-neighbour query exists anywhere).

Dead pieces removed (7 files, +1 / −252):

- `question_generation_context_embeddings` table (pgvector store, created in `20240603160336_vector_store.sql`) — dropped via a new `__drop` migration; the create migration is left intact.
- `ee/lib/contextEmbeddings.ts` and `contextEmbeddings.sql` (`syncContextDocuments` plus insert/check/delete blocks — all writes, no retrieval query exists anywhere).
- The "Resync context documents" admin button and its `sync_context_documents` action on the Administrator → Settings page (the only caller of `syncContextDocuments`), plus the now-unused `isEnterprise` import and the now-orphaned `<hr />` separator on that card.
- `QuestionGenerationContextEmbeddingSchema` and the `question_generation_context_embeddings` entry in `db-types.ts`, and the `database/tables/question_generation_context_embeddings.pg` snapshot.

This is the embeddings half of #14028. Two related cleanups are deliberately left for follow-ups because they are not safe mechanical removals:

- `ai_question_generation_prompts` (+ `enum_ai_question_generation_prompt_type`) is still written and read by the live v2 draft editor (`instructorAiGenerateDraftEditor.ts`, `instructorAiGenerateDrafts.ts`), so removing it needs a behavioral change, not just a drop.
- Removing the `pgvector` extension touches CI runner images, the native-install scripts, and the docs; better as its own change once this table is gone.

Verified in a live container at the issue's base commit: the drop migration applies (table gone, `pgvector` retained), and the two schema-consistency tests (`database.test.ts`, `db-types.test.ts`) stay green. Before/after screenshots of the admin LLM card are in the PR.
