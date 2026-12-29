# Veil V2

Veil runs a local model in a browser worker, masks sensitive text and lets you reveal selected values in a reply. Review the provider preview, correct individual findings and copy the protected text. The browser demo uses a local simulator.

**Experimental. Automatic detection can miss sensitive information. Review the protected text before sharing it. Use fictional examples.**

[Open Veil](https://vinetum.github.io/veil/) · [Evaluation](https://vinetum.github.io/veil/#evaluation) · [Architecture](docs/ARCHITECTURE.md) · [Walkthrough](docs/WALKTHROUGH.md)

![Veil V2 showing a payment reminder with four highlighted matches and three unique replacements](docs/demo.png)

## Run locally

Use Node 24 and npm. The model files are included in the repository. No inference account, API key or separate model installation is needed.

```sh
npm ci
npm run dev
```

Open [the local playground](http://127.0.0.1:5173/). Try **International** and open **What changed?** to inspect the model and rule matches. In **Payment reminder**, simulate a reply and reveal only the person token. Choose **Financial** to see the amount block the request.

- **General** blocks detected credentials, SSNs, checksum-valid card patterns, bank account and IBAN patterns, and passports. Other enabled categories are masked.
- **Financial** also blocks amounts. **Healthcare** adds birth dates and medical findings. **Developer** adds IP addresses and employee IDs. **Strict** adds phone and amount blocks to any preset.
- **Categories** controls optional masks. **Keep visible** excludes one occurrence. **Mask selection** covers a missed phrase. Blocks cannot be overridden.

## Privacy boundary

The browser loads the detector from the same site, scans locally and simulates replies. It has no external inference, analytics or persistent prompt history. The reverse map lives in memory. Editing the prompt invalidates the previous preview, reply and tokens. If the model fails, a warning identifies reduced coverage and rules continue locally.

**Use fictional data and review every preview.** Misses, deliberately excluded values and context can remain readable. Clipboard history, browser extensions and downstream tools may retain data. Veil cannot ensure anonymity, secure erasure or regulatory compliance. Each prompt and reply is limited to 4,000 UTF-16 units.

## Evaluation

The [original held-out run](eval/pre-fix.json) on 145 synthetic prompts scored **79.56% F1** with five missed Balanced blocks. Those failures informed the release fixes. All results in the release column are **regression tests on previously reviewed prompts**. No new unseen accuracy estimate is available.

| Prompts | Pre-fix F1 | Release F1 | Release precision | Release recall | Missed Balanced blocks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original 50 | 99.01% | 99.01% | 98.04% | 100% | 0 → 0 |
| Reviewed 308 | 99.20% | 99.20% | 99.36% | 99.04% | 0 → 0 |
| Former holdout 145 | 79.56% | 84.25% | 83.94% | 84.56% | 5 → 0 |

The release blocked all 29 expected high-risk prompts on the 145-prompt set, including the previously partial IBAN. One harmless prompt was blocked. Six labeled values remained at least partly visible in approved previews. Exact-match scores require the correct category and character boundaries.

[Detection quality and limitations](docs/DETECTION-QUALITY.md) · [Per-category regression results](eval/report.json) · [Mobile preview](docs/mobile.png)

[Newmean PII Small](https://huggingface.co/newmean-ai/pii-small) uses **7.92 MB** for Q4 weights and tokenizer before HTTP compression. [Chromium 161 on macOS arm64](eval/browser.json) measured worker startup at **292.3 / 347.1 ms** p50/p95 across five fresh localhost contexts. Warm model inference measured **7.9 / 12.4 ms** over 250 short prompts. This excludes the 180 ms typing delay, page rendering and policy checks.

Powered by [newmean.ai](https://newmean.ai). See [model licensing and redistribution](docs/ARCHITECTURE.md#model-redistribution).

## Local gateway

Run `npm run gateway` and, in another terminal, `npm run demo:gateway`. The standalone Fastify server uses the same local detector and a simulator. It accepts trusted loopback clients only.

```sh
curl -H 'Content-Type: application/json' http://127.0.0.1:8787/v1/protect \
  -d '{"prompt":"Send to sample@example.org.","policy":"balanced","preset":"general"}'
```

`POST /v1/protect` returns approved text and metadata. `POST /v1/chat` returns a validated, masked reply. Both require `prompt` and `policy` and accept an optional `preset`. The map stays private. A block returns 422 before provider dispatch. For local Ollama with `qwen2.5:0.5b` already installed, use `npm run gateway:ollama` instead. See [gateway controls](docs/ARCHITECTURE.md#gateway).

## Verify and build

```sh
npx playwright install chromium
npm run verify
npm run tune
npm run bench
npm run bench:browser
```

`verify` runs lint, TypeScript, Vitest, evaluation, the production build and Playwright at desktop and phone sizes. `tune` compares sensitivity settings on development data without changing the live detector. The benchmarks measure Node and Chromium separately. The browser benchmark refreshes `eval/browser.json`. Rebuild to include new timing results.

The [GitHub Pages workflow](.github/workflows/pages.yml) checks pull requests and publishes only `dist/` from verified pushes or manual runs on `main`. The production base is `/veil/`. Run `npm run build` followed by `npm run preview` to inspect it locally.
