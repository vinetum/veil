# Veil

Veil highlights sensitive text before you share a prompt with AI. Review exactly what a provider would receive, mask missed phrases, and reveal selected values in a reply. The browser demo uses a simulator. The local HTTP gateway can also run with Ollama.

[Open the playground](https://vinetum.github.io/veil/) · [Code walkthrough and demo script](docs/WALKTHROUGH.md) · [Evaluation results](eval/report.json)

![The payment reminder in Veil, showing four matches and three unique replacements](docs/demo.png)

## Quick start

Use Node 24 and npm. The checked-in report lets the playground start immediately after installation.

```sh
npm ci
npm run dev
```

Open the URL Vite prints, usually `http://127.0.0.1:5173/`. The payment reminder has four matches but only three tokens because the name repeats. Click **Simulate reply**, select the person token and choose **Reveal selected**. Switch to **Strict** to see the amount block the request.

## Architecture

- The [React editor](web/) scans and restores text in the tab. Production blocks network connections with `connect-src 'none'`. Veil cannot monitor other apps or intercept ChatGPT.
- The [TypeScript engine](core/) checks every candidate against the policy before merging overlapping spans. Equal values of the same type share a token within one run. A random suffix helps distinguish runs and provides no authentication.
- The [simulator](core/provider.ts) receives only the approved prompt. It drafts a reminder or returns a labeled echo or acknowledgement. The [Fastify gateway](gateway/) runs separately from the site.

## What gets caught

| Finding | Supported examples or method | Balanced | Strict |
| --- | --- | --- | --- |
| Person | Compromise English name heuristic | Mask | Mask |
| Email | Common ASCII addresses with a dotted domain | Mask | Mask |
| Phone | Ten US digits, optional 1 or +1, parentheses, spaces, dots or hyphens | Mask | Block |
| Amount | Numeric $ or USD amounts, including grouped thousands and decimals | Mask | Block |
| SSN shape | Nine digits, optionally separated in 3-2-4 groups by spaces or hyphens | Block | Block |
| Credential | Labeled assignments with = or : such as api_key=DEMO_VALUE_ONLY, password, secret or access_token | Block | Block |
| Manual | Exact selected range in the editor | Mask | Mask |

Veil passes clean prompts through. A block overrides every mask. Each input and reply must be nonblank and at most 4,000 UTF-16 code units. Invalid input, existing token syntax and scan failures stop the request.

## Privacy and limitations

**Use fictional data and review every outgoing prompt.** Missed detections and context such as invoice numbers remain visible. Browser extensions and clipboard history can retain data. External tools have their own data practices.

The reverse map stays in memory. The app does not save prompts or replies in browser storage, URLs, telemetry or request logs. Changing the prompt, marks or policy discards the map and reply. Reset also clears session counts.

Veil rejects unknown or malformed tokens and newly detected sensitive text before reveal. It warns about missing tokens. Check the reply carefully, since a valid token can appear in a misleading context. Veil cannot guarantee anonymity or secure erasure.

## Local gateway

Run `npm run gateway` in one terminal, then `npm run demo:gateway` in another. The demo expects HTTP 200 for a masked email and 422 for a blocked assignment.

```sh
curl http://127.0.0.1:8787/health
curl -H 'Content-Type: application/json' http://127.0.0.1:8787/v1/protect \
  -d '{"prompt":"Send to sample@example.org.","policy":"balanced"}'
curl -H 'Content-Type: application/json' http://127.0.0.1:8787/v1/chat \
  -d '{"prompt":"Send to sample@example.org.","policy":"balanced"}'
curl -i -H 'Content-Type: application/json' http://127.0.0.1:8787/v1/chat \
  -d '{"prompt":"Call 202-555-0142.","policy":"strict"}'
```

Both POST routes accept only `prompt` and `policy`. Protect returns approved text and decision metadata. Chat returns a validated, still-masked reply with the provider and missing-token count. Neither returns the map. Blocked requests stop before the provider. Invalid input returns 4xx and provider failures return 502.

The unauthenticated API binds to `127.0.0.1:8787` for trusted local clients. It checks Host, rejects browser-origin requests and limits traffic to 60 requests per minute with a 32 KiB body cap.

With Ollama and `qwen2.5:0.5b` already installed, stop the simulator gateway and run `npm run gateway:ollama`. The [adapter](gateway/ollama.ts) sends a fixed instruction and the approved prompt to `http://127.0.0.1:11434/api/chat`. It disables streaming and redirects, caps responses at 64 KiB and times out after 15 seconds. CI mocks this transport.

## Verification and evidence

```sh
npx playwright install chromium
npm run verify
npm run bench
```

`verify` runs `lint`, `typecheck`, `test`, `evaluate`, `build` and `test:e2e` in order. Vitest exercises the core and real loopback routes. Playwright starts and stops a production preview under `/veil/` for desktop and phone Chromium. For manual inspection run `npm run build` followed by `npm run preview`.

`npm run evaluate` rebuilds [report.json](eval/report.json) from [50 hand-annotated prompts](eval/fixtures.ts). Only the aggregate report is bundled. This is a small synthetic regression set. Real-world accuracy remains unknown.

| Exact category and span | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Overall | 45 | 5 | 5 | 90% | 90% | 90% |

Two of 14 clean prompts triggered findings. Balanced made 50/50 correct block decisions and Strict made 49/50. Strict missed “thirty dollars”. A partial span counts as both a false positive and a miss. The report includes per-type results and uses zero for an undefined ratio.

A local run on Node 24.24.0, macOS arm64 measured **0.132 ms p50** and **0.259 ms p95** across 1,000 calls. [The benchmark](eval/bench.ts) warms up twice over the set, then times 20 passes of Balanced `protect` with nearest-rank percentiles. Network, rendering and generation are excluded. Results vary by machine and input.

## GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The [workflow](.github/workflows/pages.yml) verifies pull requests. Successful pushes and manual runs on `main` deploy only `dist/` to [vinetum.github.io/veil](https://vinetum.github.io/veil/). Only the deployment job gets Pages and OIDC write access.
