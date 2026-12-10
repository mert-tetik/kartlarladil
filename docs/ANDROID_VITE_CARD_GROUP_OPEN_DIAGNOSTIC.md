# Android Vite migration: Card Groups opening diagnostic

Date: 2026-12-10
Scope: isolated Card Groups sheet opening in the v28 QA APK on `emulator-5554`. The harness used synthetic auth, intercepted Supabase and app API requests, and made one Android InputManager tap. It did not add cards or write live user data. This diagnostic is not an acceptance test and cannot mark the surface complete.

## Harness findings

The first attempt did not reach the Card Groups case. Its shared setup waited five seconds for the account-menu control, although landing readiness arrived at about 23.6 seconds; the synthetic `/api/mobile/v1/bootstrap` fixture also returned 503 for this newly added test mode. This was test-harness setup failure, not evidence of a Card Groups regression. The isolated case now skips the unrelated account-menu setup and supplies the same synthetic bootstrap contract used by other authenticated probes.

## Runtime evidence

- The ADB-injected touch generated trusted `pointerdown`, `pointerup`, and `click` events. The opening trace is isolated from add-card actions.
- In the non-profiler run, the click was at 4.734 seconds after diagnostic instrumentation began. The sheet's lazy chunk request began about 1.97 seconds later and completed in 620 ms; the group-query chunk completed in about 1.10 seconds. The sheet did not enter the DOM until 11.739 seconds after instrumentation began (about 7.0 seconds after the click). A 5.986-second main-thread long task occupied most of the subsequent delay. The transform-to-open state followed at about 13.35 seconds after the click. Screenshot: `D:\FoxiesDeckMigrationSupport\artifacts\card-group-open-diagnostic-v28-20261210-r3.png`.
- A higher-overhead profiler run was substantially worse: it recorded a 25.779-second main-thread long task and no sheet DOM in the 12-second scheduled sample window; the later screenshot showed the sheet open. This run is explicitly emulator-/profiler-affected and is not used as a general-device timing estimate. Screenshot and raw trace: `D:\FoxiesDeckMigrationSupport\artifacts\card-group-open-diagnostic-v28-20261210-r4.png` and `.json`.
- The profiler's hottest application frames came from the `cards` bundle. Mapping against the adjacent QA source map points to `src/data/cards.ts` catalog construction/example generation; garbage-collection frames were also substantial. The exact active APK chunk did not have a matching source map, so individual minified offsets are indicative rather than exact symbolication.
- Source inspection confirms the relevant dependency chain: `mobile-card-group-sheet.tsx` uses `getCardsForGroup`; `card-groups.ts` imports `VOCABULARY_CARDS`; and `src/data/cards.ts` eagerly runs `buildCatalog()` for every catalog entry at module evaluation. The query then scans the catalog to build the language/group index. This is a strong, code-correlated explanation for the measured main-thread work; the current evidence does not establish how the same path performs on a physical device.

## Classification and next action

The account-menu timeout and bootstrap 503 were harness defects. The delayed sheet is real in the emulator trace, with a large main-thread task correlated to catalog construction and GC; it is not classified as a universal device regression or as proof that the quiz catalog architecture is invalid. No Card Groups acceptance criteria were relaxed, and the surface remains pending.

Next, isolate the Card Groups data dependency so opening this UI does not eagerly materialize the full vocabulary catalog. Preserve the existing card IDs, group membership, localization, inventory rules, and offline behavior. Validate the candidate set against current `getCardsForGroup` results before running the full Card Groups acceptance suite again.

## Validation

- `node --check scripts/test-vite-migration-android-returning-user.mjs`: passed.
- `git diff --check`: passed.
- `npm test -- src/app/components/mobile-card-group-sheet.test.tsx src/features/cards/card-groups.test.ts`: 2 files, 10 tests passed (51.06 seconds on this workspace).
- The diagnostic run intentionally reports `pass: false`; it is evidence gathering only, not surface acceptance.
- No build, production deployment, database write, or app UI change was made.
