# Veil V2 detection quality

## Release regression results

Only the [pre-fix run](../eval/pre-fix.json) measured optimized V2 on the 145 prompts before their errors were reviewed. The release uses that feedback. **All release scores measure regression performance on known examples.** The labels are unchanged.

| 145 prompts | Exact hits | Extras | Misses | Precision | Recall | F1 | Balanced missed / extra | Strict missed / extra |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pre-fix held-out V2 | 109 | 29 | 27 | 78.99% | 80.15% | 79.56% | 5 / 1 | 5 / 1 |
| Release without ML | 106 | 16 | 30 | 86.89% | 77.94% | 82.17% | 0 / 1 | 1 / 1 |
| Release with ML | 115 | 22 | 21 | 83.94% | 84.56% | 84.25% | 0 / 1 | 0 / 1 |

The release blocks all 29 expected Balanced cases with or without ML. A password requirement still triggers an unnecessary block. F1 on the original 50 and reviewed 308 remains 99.01% and 99.20%, respectively.

### Five missed Balanced blocks

Four identifiers had been masked under a lower-risk category. The spaced IBAN had been masked only in part. [Field rules](../core/rules.ts) now recognize the entire sensitive value before policy checks.

| Former holdout line | Failure | Release change |
| --- | --- | --- |
| 50 | Dotted SSN after an intervening verb | Accept bounded linking phrases after an SSN label |
| 59 | Bank label after the account number | Check for a nearby trailing account label |
| 60 | Account label with multiple separators | Allow combinations of punctuation and field markers |
| 61 | Grouped IBAN separated from its label by prose | Recognize plausible compact and grouped IBANs independently of the label, including invalid check digits |
| 67 | French passport label with a number marker | Recognize localized field names and number markers |

Strict had already blocked one account as a phone number but missed a compensation amount. Improved salary cues address that separate error. [Regression tests](../tests/release.test.ts) use different synthetic values, check rules with and without model predictions and verify that neither gateway route dispatches blocked prompts.

### Remaining exposure and precision cost

Of 21 exact misses, 14 were fully concealed, three partly concealed and four untouched. One partly concealed credential triggered a block. **Six values remained at least partly readable in approved previews**, down from eight. Review names, address boundaries, institutional identifiers and indirect medical references carefully. Three of 30 clean prompts triggered a finding.

Enabling ML added nine exact matches and six extras compared with release rules alone. Of 22 extras, 11 came from the model alone, one from Compromise, one from rules and nine from mixed evidence. See the [release diagnostics](../eval/diagnostics.json) and [per-category scores](../eval/report.json). A model and rule can overlap, so attribution alone cannot establish causality.

## Historical evaluation before the release fixes

The [frozen starting implementation](../eval/v2/) reproduces the previous results on the unchanged [50 original prompts](../eval/fixtures.ts) and [308 reviewed prompts](../eval/holdout.txt). A separate [80-prompt development file](../eval/development.txt) supports sensitivity experiments. The [fresh test set](../eval/fresh.txt) contains 136 hand-labeled spans and 30 clean prompts. Its labels were written independently of detector output. The same author created the synthetic sets and implemented the detector. No independent human adjudication was performed.

[SHA-256 digests](../eval/frozen.json) record all four label files and the final detector before the first fresh run. The evaluator checks label digests and duplicate prompts, strips the annotations and compares the same strings. The detector hashes refer to the pre-fix run. The tables below preserve the original comparison. “Fresh” refers to the 145 prompts at that time and “Optimized V2” refers to the pre-fix detector.

| Prompts | Version | TP | FP | FN | Precision | Recall | F1 | Clean prompts flagged |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 original | V1 | 45 | 5 | 5 | 90.0% | 90.0% | 90.0% | 2/14 |
| 50 original | Prior V2 | 45 | 13 | 5 | 77.6% | 90.0% | 83.3% | 7/14 |
| 50 original | Optimized V2 | 50 | 1 | 0 | 98.0% | 100.0% | 99.0% | 1/14 |
| 308 reviewed | Prior V2 | 267 | 51 | 46 | 84.0% | 85.3% | 84.6% | 4/40 |
| 308 reviewed | Optimized V2 | 310 | 2 | 3 | 99.4% | 99.0% | 99.2% | 0/40 |
| 145 fresh | Prior V2 | 89 | 50 | 47 | 64.0% | 65.4% | 64.7% | 8/30 |
| 145 fresh | Optimized rules | 100 | 16 | 36 | 86.2% | 73.5% | 79.4% | 1/30 |
| 145 fresh | Optimized V2 | 109 | 29 | 27 | 79.0% | 80.2% | 79.6% | 3/30 |

An exact hit requires matching both the category and the complete character range. An oversized mask can therefore be both a false positive and a false negative. The [diagnostic code](../eval/diagnostics.ts) also measures coverage by all selected ranges. Of 46 prior misses on the reviewed set, 29 were completely covered, seven were partial and ten had no overlap. **17 labeled values were at least partly exposed in a Balanced preview, falling to one.** On the fresh set the same measure fell from 15 to eight. For optimized V2, 18 of the 27 fresh misses were fully covered, four were partial and five had no overlap. One partially covered credential triggered a block. These counts describe potential exposure in approved text, not network transmissions.

### Historical policy failures

The original five Balanced misses all involved missing contextual rules. They are now blocked even without ML. The [HTTP tests](../tests/gateway.test.ts) exercise other examples of the same families and check for zero provider calls.

| Reviewed line | Prior behavior | Change |
| --- | --- | --- |
| 110 | Dotted SSN masked as a generic ID | Accept alternate separators with SSN or social security context |
| 132 | Abbreviated account label produced a generic ID | Recognize abbreviated account labels |
| 133 | The account’s trailing digits stayed visible | Handle account suffixes and last-digit phrasing |
| 138 | Punctuation between passport and number produced a generic ID | Accept intermediate punctuation and field labels |
| 144 | A passport identifier preceding its label stayed visible | Recognize a nearby trailing document label |

On the original 50, Balanced went from two unnecessary blocks to zero. On the reviewed 308, Balanced missed five then zero, with one extra in each version. A staff ID with the structure of an SSN still blocks. Strict went from six missed and three extra to zero missed and three extra. The reviewed Japanese address includes a postal prefix outside the label. A medical reference without clear diagnostic context remains visible.

**The pre-fix detector missed five Balanced blocks** out of 29 expected high-risk prompts. The previous detector missed 12. One extra block remains in each version. Strict also missed five with one extra after optimization.

- Lines 50, 59, 60 and 67 contain an SSN after an intervening verb, a trailing bank label, doubled field punctuation and a non-English passport abbreviation. A different category covered each value, so a request could still proceed.
- Line 61 has a spaced IBAN separated from its label by prose. Only part of the value was covered. This exposure prompted the release fix.
- Line 124 describes a password requirement. The conservative credential rule blocked that sentence.

### Historical sources of errors

The following counts are **false positives / exact misses**. The [source attribution](../eval/diagnostics.ts) groups the methods on all findings overlapping a range. Mixed means that at least two method families contributed. A no-overlap miss cannot be attributed to a single detector. This is descriptive attribution. Compare the rules-only runs to assess the net effect of enabling ML.

| Method | Reviewed before | Reviewed after | Fresh before | Fresh after |
| --- | ---: | ---: | ---: | ---: |
| Model alone | 17 / 9 | 1 / 1 | 27 / 20 | 18 / 12 |
| Compromise alone | 11 / 3 | 0 / 0 | 4 / 0 | 1 / 0 |
| Deterministic rules alone | 3 / 3 | 1 / 1 | 3 / 2 | 1 / 0 |
| Mixed evidence | 20 / 21 | 0 / 0 | 16 / 15 | 9 / 10 |
| No overlap | 0 / 10 | 0 / 1 | 0 / 10 | 0 / 5 |

On the original 50, the 13 prior extras came from five model-only findings, two heuristics, two rules and four mixed findings. Imperatives were mistaken for people, software terms for names and scheduled dates for birthdays. A model secret label on an ordinary email overrode its email category. The remaining extra is an obfuscated sample email that the model masked conservatively.

The previous 308-prompt comparison added 17 exact hits and 19 extra predictions with ML. The optimized comparison adds 19 hits and removes three extras. On the fresh set the model adds nine hits and 13 extras relative to optimized rules. Net gains include four people, three birthdays, one address, one phone, one organization and one generic ID, offset by two lost place matches. The enabled model favors recall. The precision cost is material.

### Historical category errors

Each cell again shows FP / FN. The [pre-fix archive](../eval/pre-fix.json) includes optimized category precision, recall and F1.

| Category | Reviewed before | Reviewed after | Fresh before | Fresh after |
| --- | ---: | ---: | ---: | ---: |
| Credential | 1 / 1 | 0 / 0 | 4 / 3 | 3 / 2 |
| Card | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Bank account | 3 / 5 | 0 / 0 | 0 / 6 | 0 / 3 |
| Passport | 0 / 2 | 0 / 0 | 0 / 4 | 0 / 1 |
| SSN | 2 / 2 | 1 / 0 | 0 / 2 | 0 / 1 |
| Student ID | 0 / 3 | 0 / 0 | 0 / 3 | 0 / 2 |
| Employee ID | 2 / 4 | 0 / 1 | 0 / 5 | 0 / 2 |
| Birth date | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| IP address | 4 / 4 | 0 / 0 | 2 / 2 | 0 / 0 |
| Medical | 0 / 4 | 0 / 1 | 0 / 4 | 0 / 2 |
| Email | 2 / 2 | 0 / 0 | 4 / 2 | 3 / 1 |
| Phone | 1 / 1 | 0 / 0 | 1 / 0 | 1 / 0 |
| Amount | 2 / 4 | 0 / 0 | 1 / 4 | 0 / 1 |
| Address | 4 / 4 | 1 / 1 | 5 / 5 | 4 / 4 |
| Location | 3 / 1 | 0 / 0 | 3 / 1 | 0 / 2 |
| Organization | 4 / 3 | 0 / 0 | 1 / 2 | 2 / 2 |
| Person | 14 / 5 | 0 / 0 | 9 / 4 | 7 / 4 |
| Other ID | 9 / 1 | 0 / 0 | 20 / 0 | 9 / 0 |

Name boundaries now use role cues, initials, surname particles and adjacent model evidence. Explicit organization and person spans can override an enclosed place guess. Street suffixes stop earlier, and selected postal formats extend address spans. Precise structured matches constrain wrappers, labels and ports that the model attached to a value. Technical and non-person contexts suppress likely software, calendar, status and object-name false positives. Explicit credential assignments, overlapping mandatory blocks and manual masks retain priority.

Fresh errors cluster in broad ID predictions, name fragments, international addresses, unusual field labels and indirect medical language. A false positive can still make reply validation conservative. Generic IDs are particularly ambiguous and do not substitute for a high-risk decision.

## Threshold experiments and cost

The pinned SDK exposes a sensitivity adjustment and discrete spans. It does not supply calibrated per-span confidence probabilities. [The experiment](../eval/sensitivity.ts) runs the real local model at −0.6, −0.3, 0, +0.3 and +0.6 on development data only. It selects the highest F1 setting for each of eight model-derived categories, breaking ties by recall and then preferring the default. The mixed test combines predictions from the selected runs before applying the full policy. No confidence percentages are invented.

After contextual validation, every tested setting produced 53 exact hits, zero extras and two misses on 80 development prompts. The [mixed configuration](../eval/sensitivity.json) gave no improvement. The default remains a single inference pass. This small development sample cannot establish equivalent behavior on other workloads.

The pre-fix paired Node 24.24.0 arm64 run used the same model spans with alternating check order on 200 short prompts. Prior and optimized checks took 0.164 / 0.315 ms and 0.181 / 0.384 ms p50/p95 respectively. Including the shared inference measurement, the totals were 7.972 / 10.765 ms and 7.996 / 10.784 ms. Browser worker startup over localhost changed from 292.1 / 360.3 ms to 292.3 / 347.1 ms. Warm worker inference changed from 7.7 / 10.6 ms to 7.9 / 12.4 ms. Browser timings are separate runs, exclude rule processing, and vary with system load. The model and tokenizer are unchanged at 7,922,830 bytes.

Run `npm run tune` for development sensitivity, `npm run evaluate` for the comparison, `npm run bench` for paired Node timings and `npm run bench:browser` for Chromium. Use new, independently labeled prompts to estimate performance on unseen data.
