# Veil V2 architecture

## One prompt, two local entry points

The [browser playground](../web/Playground.tsx) and the [loopback gateway](../gateway/server.ts) share TypeScript detection, policy and token logic. The static site never connects to Fastify. Neither entry point requires an inference service.

1. Validate nonblank Unicode text up to 4,000 UTF-16 units. Reject existing placeholder syntax. The editor waits 180 ms after typing or pasting. Example buttons can scan immediately.
2. [Browser inference](../web/inference.ts) starts a [module worker](../web/detector.worker.ts). It loads fixed same-origin files, checks their hashes and reports byte progress. Only a ready worker accepts a prompt. Node reads the same two files [from disk](../gateway/model.ts).
3. [The model adapter](../core/model.ts) translates token labels into candidate spans. [Rules](../core/rules.ts), [pattern checks and Compromise](../core/detect.ts) add candidates to the same list. Each result has a category, start, exclusive end and source. The [context checks](../core/context.ts) combine fragmented names, trim syntax around structured fields and distinguish personal mentions from common software and calendar terms. Only model inference runs on the browser worker. The short synchronous checks and policy run in the page.
4. [Policy](../core/protect.ts) considers every candidate before merging overlapping ranges. A block cancels the whole request. Otherwise Veil protects the complete union if any matching category is enabled. Category order resolves the displayed type. A manual selection locks the union. Excluding one optional occurrence deliberately leaves it readable. Changing presets restores all categories.
5. Build a fresh string from untouched text and request-specific placeholders. Identical values of the same type share a token. The reverse map never enters [the provider envelope](../core/provider.ts). A random 32-bit suffix reduces accidental token reuse and provides no authentication.
6. Replace placeholders with spaces for the reply scan. [Reply validation](../web/ResponsePanel.tsx) checks exact token membership, malformed tokens, exposed originals and fresh findings in the remaining text. Missing tokens produce a warning. A single pass restores selected values. A valid token can still be used misleadingly. A reply repeating a deliberately excluded finding can also be rejected.

Each edit immediately removes the old preview and disables sharing. A new draft object, monotonically increasing job IDs and cleanup of pending callbacks prevent late results from being applied, including after changing text back. Changing masks or policy regenerates tokens and discards the reply. Text edits clear manual marks and occurrence exceptions. Category choices persist in the tab until reset or preset change.

## Model selection

[Newmean PII Small v1.1.0](https://huggingface.co/newmean-ai/pii-small/tree/1c272b3335bb8ed24efcccab41fff6e761707d31) is a four-layer multilingual token classifier derived from mMiniLMv2. It uses roughly 9.6 million parameters and a compact tokenizer. The authors describe training for 54 languages. Veil has tested a subset of examples, with no language-by-language reliability claim. The [SDK](https://github.com/newmean-ai/pii) and weights are Apache 2.0 licensed. See the distributed [license](../public/LICENSE.txt) and [notices](../public/NOTICE.txt).

| Option reviewed | Fit for this project |
| --- | --- |
| [Transformers.js](https://huggingface.co/docs/transformers.js/custom_usage) with [quantized BERT NER](https://huggingface.co/Xenova/bert-base-NER) | Local model and WASM paths are configurable. General English person, organization, location and miscellaneous tags leave much of the PII task to rules. |
| [Bastion multilingual PII Small](https://huggingface.co/Project-Bastion/multilingual-pii-detector-small) | Broader multilingual coverage, but its int8 ONNX weights alone are roughly 137 MB. That is a high first-load cost for a static playground. |
| Newmean Small Q4 with its own runtime | PII-specific labels, small assets, source offsets and a dedicated WebAssembly SIMD engine that reads this compressed architecture in browsers and Node. No WebGPU or remote runtime dependency. |

The alternative review compared published artifacts and runtime capabilities. Only the chosen model was benchmarked here. Its value is clearest on names and addresses. The [rules-only comparison](DETECTION-QUALITY.md) shows the precision cost. Vite bundles the built-in runtime locally and excludes the optional ONNX Runtime Web backend. No external fallback is configured.

| Pinned file | Bytes | SHA-256 |
| --- | ---: | --- |
| [model_q4.onnx](../model/model_q4.onnx) | 7,112,241 | `1cbd7e8e4d840db3d919838fc9dc4496a324af40016508faf71ba2d001ad9e4d` |
| [tokenizer.web.json](../model/tokenizer.web.json) | 810,589 | `11838f41d00124e43170c8f4e6d025ac5ea301ffee40bc0508b1a412c4fbf11d` |

The two assets total 7,922,830 bytes, excluding runtime JavaScript, page assets, headers and transport compression. The SDK version is pinned to 1.7.3. Its regex pass and Cache API storage are disabled. Its fetch adapter accepts exactly two resource identifiers under a dummy `veil.invalid` prefix and resolves them locally. Browser fetches use fixed build URLs with same-origin mode, redirects rejected, credentials omitted and no referrer. Node reads allowlisted paths. Neither adapter accepts a URL from a prompt.

## Model redistribution

The [model card](https://huggingface.co/newmean-ai/pii-small) and [SDK](https://github.com/newmean-ai/pii) both specify Apache 2.0. [Section 4 of the license](https://www.apache.org/licenses/LICENSE-2.0#redistribution) permits redistribution, including commercial use, provided the applicable conditions are met. Keep a copy of the license, preserve relevant source and attribution notices, include the applicable NOTICE text and mark files changed from upstream. Veil redistributes unmodified model and tokenizer bytes, uses the SDK as a dependency and implements its own postprocessing separately. The bundled application makes no claim of upstream endorsement.

The model and installed SDK carry identical LICENSE and NOTICE files. The production site distributes [LICENSE.txt](../public/LICENSE.txt) and [NOTICE.txt](../public/NOTICE.txt), linked in How it works. The notice includes the MIT attributions for mMiniLMv2 and the XLM-R tokenizer. The upstream product credit is optional and included in the README. [Tests](../tests/quality.test.ts) compare the shipped text to the model and installed SDK. Recheck these conditions on any model or SDK upgrade.

## High-risk fields

[The release rules](../core/rules.ts) recognize short linking phrases, compound separators and multilingual field markers. Strong IBAN shapes can trigger a bank block even without a label. A bank account label may follow the number. The filter prioritizes concealment over validating check digits or account ownership. Labeled compensation also recognizes linking verbs under Strict and Financial.

The same deterministic checks run in the browser when model loading fails. [Regression tests](../tests/release.test.ts) cover different synthetic values with and without model predictions, disabled categories, overlapping signals, reply checks and both gateway routes. A block creates no approved text or reverse map.

## Privacy and failure handling

The production document uses `connect-src 'none'`, `worker-src 'self'` and local-only scripts and styles. External module workers have their own network context. The worker loads static assets before receiving text. The page policy alone does not enforce the worker’s behavior. Browser tests observe first-party requests, switch offline after initialization and check storage. Ordinary HTTP caching of static files is possible. Development uses Vite’s local reload connection.

There is no prompt telemetry or app persistence. The page keeps the current draft, selection, token map, reply and session counts in memory. Reset clears them from the interface. Garbage collection, operating system caches, extensions, clipboard history and other applications are outside Veil’s control. Review any text leaving the app, including contextual clues and false negatives.

A failed load, integrity error, 45-second startup timeout or 15-second inference timeout terminates the worker. The browser warns that only rules and heuristics remain, then rescans without the model. Reload to retry. The gateway rejects a failed scan before dispatch. The model requires a modern browser with module workers, WebAssembly SIMD and secure-context Web Crypto, available on HTTPS and loopback.

## Coverage and limits

These are candidate detectors. Format checks cannot establish ownership, sensitivity or validity. See [the aggregate report](../eval/report.json) for per-category counts.

| Category | What Veil looks for | Where review matters |
| --- | --- | --- |
| Person | Multilingual model, English name heuristic and explicit name labels | Mononyms, lowercase names, transliteration and uncommon scripts may be missed. Products can resemble names. |
| Email | Common dotted-domain forms plus model | Quoted, internationalized, obfuscated and malformed addresses may be partial or missed. |
| Phone | US formats, international prefixes, labeled numbers and model | Local dialing conventions, extensions and short codes vary. IDs can resemble phones. |
| Address | Model, numbered streets with common English suffixes and PO boxes | Unit, city and postal boundaries can be incomplete, especially across lines or languages. |
| Birth date | Model and common numeric or English birth labels | Dates can be ambiguous. A matched date may be impossible or unrelated to a birth. |
| SSN | Nine digits, common 3-2-4 separators and labeled dotted forms | Other identifiers can match. Issuance is unchecked. Partial or irregular forms can escape. |
| Card | 13–19 digits with optional spaces or hyphens and a Luhn checksum | Some non-card numbers pass. Truncated, obscured or unusually separated cards can be missed. |
| Bank account | Account and routing labels, trailing bank labels, compact or grouped IBAN shapes | The detector blocks plausible IBANs even with incorrect check digits. Unfamiliar spacing, long intervening prose or short fragments can escape. |
| Passport | Leading or trailing passport label, localized number markers and a digit-bearing identifier | Country formats and labels vary. Unlabeled IDs may get only a generic mask. |
| Student ID | Student, campus or university label with an ID-like field | School-specific labels, letter-only codes and unusual punctuation are weak. |
| Employee ID | Employee, staff, worker or badge context | Internal naming schemes and mixed separators can confuse boundaries. |
| IP address | IPv4 octets and common full or compressed IPv6 groups | Versions can look like IPs. Mixed IPv4/IPv6 and zone suffixes can be partial. |
| Credential | Labeled assignments, common key prefixes, bearer values and model secret labels | Novel formats, split and unlabeled secrets can escape. Examples can trigger blocks. |
| Amount | Selected currency signs, codes, English units and salary cues | Other currencies, locale separators, ranges and free-form compensation are incomplete. |
| Organization | Model, Compromise and common suffixes | Products, teams and company names overlap. Abbreviations are ambiguous. |
| Location | Compromise place names and incidental address coverage | English-biased, weak on small localities, ambiguous words and many non-English names. |
| Medical | Labeled record IDs and a short English list of conditions or allergies with context | No general clinical understanding. Symptoms, drugs, uncommon conditions and indirect disclosures often escape. |
| Other ID | Digit-bearing model ID or financial spans after filtering | Broad and noisy. Four exact hits and three extras on the 145-prompt regression set. This label alone never establishes a card or account block. |
| Manual | Exact selected range, merged with overlaps | Protects that selection only. It cannot infer a missed block category and clears on editing. |

The SDK also has URL and username labels. Veil does not claim coverage for them. Category switches control masking. All detected block rules remain locked, including Strict and preset additions.

## Gateway

Fastify binds to `127.0.0.1:8787` with request logging disabled, a 32 KiB limit, 60 requests per minute, Host validation and browser-origin rejection. It is unauthenticated and intended for trusted local clients. `GET /health` reports the selected provider. The POST routes require a string prompt and `balanced` or `strict` policy. Optional presets are `general`, `financial`, `healthcare` and `developer`. Unknown fields, including client-supplied exceptions and learned spans, are rejected.

Only the approved prompt reaches the simulator or the optional [Ollama adapter](../gateway/ollama.ts). The latter uses a fixed loopback address and model, disables redirects and streaming, limits responses to 64 KiB and times out after 15 seconds. Invalid replies and provider errors return 502 without provider text. External clients and local model servers have their own retention behavior.

## Reading the evidence

[The evaluator](../eval/evaluate.ts) strips annotations and checks the unchanged [label digests](../eval/frozen.json). The detector hashes in that manifest describe the historical pre-fix implementation. The [original 50](../eval/fixtures.ts) and [reviewed 308](../eval/holdout.txt) informed optimization. The [145 additional prompts](../eval/fresh.txt) were held out for the [pre-fix measurement](../eval/pre-fix.json). Their subsequent use in development makes the release run a regression test. The [80 sensitivity examples](../eval/development.txt) remain separate.

The dashboard shows both archived and current aggregate counts. A true positive requires an exact category and range. A type or boundary error can count as an extra and a miss even when all characters are hidden. Block decisions are scored separately. See the [quality report](DETECTION-QUALITY.md) for the method, timing and limitations.

[Browser timings](../eval/browser-bench.ts) use five fresh Chromium contexts and the production worker over loopback. Each warms up on the original 50 prompts and times a second pass inside the worker. Startup includes loading local assets and verifying them. The p95 of five starts is the maximum. Warm timings exclude messaging, debounce, rules and rendering. Transfer over a remote network and physical phone performance were not measured.

[Node timings](../eval/bench.ts) use one warmup and four timed passes over the original 50. The paired comparison shares model inference and alternates the order of the synchronous checks. All percentiles use nearest rank. Hardware, input length and runtime affect results.

Keep development prompts separate from evaluation. After reviewing these results, use fresh, independently labeled examples to estimate the effect of future tuning.
