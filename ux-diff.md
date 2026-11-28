### Visual verification

UX harness, `ux-verify/before` against `ux-verify/after` · scenarios: `fresh`, `steady`

| Scenario | Screen | Problem | Before | After |
| -------- | ------ | ------- | -----: | ----: |
| fresh | offline-cold | page-has-heading-one | 1 | 0 ✅ |
| fresh | offline-warm | page-has-heading-one | 1 | 0 ✅ |

**Failing elements: 8 → 6** · 2 improved · 0 worse · 6 unchanged
Screens captured: 51 → 56 · blocked: 2 → 0 · console/network errors: 12 → 12

**Console or network errors not seen before:**
- `steady/offline-cold` 504 GET http://127.0.0.1:3210/api/media/tts/ae/ae7234bfecb373a653a1afa1572105800eb4a99ff0dfd71141660a300e209b19.slow.opus

Captured on one side only (not compared): `fresh/lesson-choose` (after only), `fresh/lesson-choose-retry` (after only), `fresh/lesson-done` (before only), `fresh/review-choice-answer` (after only), `steady/lesson-choose` (after only), `steady/lesson-choose-right` (after only), `steady/lesson-done` (before only), `steady/lesson-practice-retry` (after only), `steady/review-choice-answer` (after only)

<details><summary>Unchanged failures</summary>

| Scenario | Screen | Problem | Before | After |
| -------- | ------ | ------- | -----: | ----: |
| fresh | not-found | document-title | 1 | 1 |
| fresh | not-found | html-has-lang | 1 | 1 |
| fresh | not-found | page-has-heading-one | 1 | 1 |
| steady | not-found | document-title | 1 | 1 |
| steady | not-found | html-has-lang | 1 | 1 |
| steady | not-found | page-has-heading-one | 1 | 1 |

</details>

_The review and speaking screens show whichever card the session dealt, so a change there can be a different card rather than a different app. Light mode only._
