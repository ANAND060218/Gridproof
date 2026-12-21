# How to evaluate Gridproof

Run `npm test -- decisionSafety rfiEvidence jiraIssuePanelResolver rfiReportBuilder` after `npm ci`. Run `npm test` for all suites.

The [original fixtures](BENCHMARK.md) exercise 27 labelled cases. The additional [cover revision](../src/__tests__/decisionSafety.test.js) uses different keys, a different attribute and a different location. It contains three supported and nine unsupported candidate instructions. Tests also cover multi-attribute substitution, scans, version comparison and approval transitions. The [seed integration test](../src/__tests__/rfiEvidence.test.js) checks the two-value order through retrieval, draft verification and PDF rendering.

These are author-written synthetic examples with mocked service responses. They do not establish field accuracy, independent validation or time savings.

## Field evaluation protocol

Give two reviewers the same set of previously unseen RFIs with approved reference decisions. Alternate manual and assisted workflows, then swap tasks so nobody sees the same question twice. Record each issue key, document versions, expected location and authority, retrieval seconds, draft seconds, incorrect instructions blocked, false alarms, missed deadlines and reviewer corrections. Include scanned drawings and non-applicable orders. Report sample size, medians, disagreement counts and exclusions. Keep the reference decisions separate until scoring.
