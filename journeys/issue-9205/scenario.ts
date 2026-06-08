import { test } from '@playwright/test';

// Minimal no-op scenario: this is a VERIFICATION journey (schema cleanup),
// not a bug-repro journey. run-journey.sh only needs this file to exist so it
// will boot the warm stack + golden DB; the actual signal is PL's own test
// suite run via run-pl-tests.sh (the migration RED->GREEN testMigration test,
// plus database.test.ts / db-types.test.ts schema-consistency and the full
// vitest suite). The dropped column has zero readers/writers, so there is no
// user-facing surface to drive in the browser.
test('verification boot placeholder', async () => {
  // intentionally empty
});
