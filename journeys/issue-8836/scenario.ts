import { test } from '@playwright/test';

// issue-8836 is a TASK (Zod validation of the external-grader result envelope),
// not a UI bug. There is no rendered surface to reproduce and no live external
// grader available in this environment, so the proof lives at the slice layer:
//
//   apps/prairielearn/src/lib/externalGraderResultSchema.test.ts
//
// run it via:
//   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 8836 \
//     apps/prairielearn/src/lib/externalGraderResultSchema.test.ts
//
// This scenario is intentionally a no-op so `run-journey` can boot/keep the
// warm stack (Postgres/Redis/S3) that Vitest's globalSetup requires.
test('issue-8836 proof is the parser unit test (no UI surface)', async () => {
  test.skip(true, 'TASK verified via externalGraderResultSchema.test.ts (slice layer)');
});
