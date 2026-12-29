# Follow one prompt through Veil V2

Start with `npm run dev` and open the [playground](http://127.0.0.1:5173/). Use fictional examples. Wait for **Local model ready**. If you see **Reduced detection**, the model did not load and some examples will behave differently.

## How can a program recognize a name?

Choose **International**. In “Call 李小明 at +86 10 5555 0123.”, the phone number has a recognizable shape. The name needs a different clue. **What changed?** shows which checks contributed to each highlight.

1. A **tokenizer** splits text into small pieces and assigns each piece a number. It also keeps track of the original character positions. These input pieces are different from the privacy placeholders that Veil will create later.
2. A **pretrained model** has already learned numerical patterns from labeled examples. A transformer lets each piece use information from its neighbors. In this example, the instruction to call someone and the nearby phone number give the name useful context. No training happens on your prompt.
3. The model labels pieces as beginning a category, continuing it or being outside a match. For example, two pieces tagged “begin person” and “inside person” become one person span. A span is just a category and two positions in the string. The model processes long text in overlapping windows.
4. The model’s stored numbers, called weights, take space. **Q4** compresses many of them to four bits each. That reduces the download and can lose precision. A **Web Worker** runs the math separately so the editor can keep accepting keystrokes.

Try the same example with a different fictional name. A model can guess incorrectly. A high score on a test set gives no guarantee about one name. Veil shows the reason for a match and gives you the final review.

## Trace the payment reminder

1. **Wait for a pause.** [The editor](../web/Playground.tsx) sends a typing draft to the [worker](../web/detector.worker.ts) after 180 ms. If you edit again, the old result loses permission to update the preview. This is called debouncing plus stale-result protection.
2. **Find spans.** [Detection](../core/detect.ts) combines model results, contextual rules and Compromise. The first “John Smith” occupies offsets [38, 48). JavaScript’s `slice(38, 48)` stops before position 48. Some characters, including many emoji, occupy two UTF-16 units.
3. **Check every rule.** [Policy](../core/protect.ts) evaluates all candidates before merging overlapping ranges. Balanced masks the four findings. Strict or Financial blocks the amount. Even a large manual selection around a credential cannot hide the block.
4. **Build a new string.** Walk left to right, copying ordinary words and inserting placeholders for sensitive spans. A Map stores key/value pairs. The same person appears twice and gets the same placeholder, so four matches produce three unique replacements. A reverse map in memory lets Veil look up originals.
5. **Inspect the boundary.** Open **Request JSON**. The [provider](../core/provider.ts) sees the masked prompt, the fact that a name repeats and the invoice reference. The reverse map remains private. The separate [Fastify gateway](../gateway/server.ts) also checks its input before dispatch.
6. **Check the reply.** Click **Simulate reply**, check only the person and press **Reveal selected**. The [reply panel](../web/ResponsePanel.tsx) validates exact placeholders and rescans the surrounding text. The amount remains hidden. Switch policy and notice that the old reply disappears.

## Correcting mistakes

- A product called “Alice” can be mistaken for a person. That is a **false positive**. Use **What changed? → Keep visible** for a single optional match. Read the preview again. **Mask again** reverses the exception.
- A confidential project name can be missed. That is a **false negative**. In **Internal code name**, select “Project Lantern” and click **Mask selection**. A manual mask covers only the selected occurrence.
- **Categories** switches eligible masks across prompts. Picking another preset resets those switches. **Reset** clears the editor, reply, settings and counts. It cannot erase anything already copied.

## A 45-second demo

| Time | Action |
| --- | --- |
| 0–10 s | Choose International and show the local model’s name match in What changed? |
| 10–20 s | Open Payment reminder and Request JSON. Explain the repeated token and visible invoice. |
| 20–30 s | Simulate a reply and reveal just the person. |
| 30–37 s | Switch to Financial. Point out the block and disabled copy action. |
| 37–45 s | Open Evaluation. Compare Pre-fix with V2 release. Explain why this is a regression test. |

## Five questions to check your understanding

1. **Why use offsets?** They preserve punctuation and distinguish repeated occurrences.
2. **Why combine a model with rules?** Context helps with names. An explicit checksum is a better way to check a card number’s arithmetic.
3. **Does a random suffix authenticate a reply?** No. The current map determines which tokens are recognized. A valid token can still be used in a misleading sentence.
4. **How do we know a block stops dispatch?** [Gateway tests](../tests/gateway.test.ts) submit HTTP requests and verify that the provider received zero calls.
5. **Why can a fully hidden name still count as a miss?** The benchmark requires exact boundaries and category. Including an extra word produces one false positive and one false negative.

## Ten-minute exercise

Extend the currency rules to recognize `NZD 45`. Keep all regression labels unchanged.

1. **Minutes 0–3.** Add a test to [core.test.ts](../tests/core.test.ts) and run `npm test`. Observe the initial failure.

   ```ts
   it("protects an NZD amount", () => {
     const run = protect("Refund NZD 45.", "balanced")
     expect([...run.values.values()]).toEqual(["NZD 45"])
     expect(protect("Refund NZD 45.", "strict").decision).toBe("block")
   })
   ```

2. **Minutes 3–7.** Add NZD alongside the other currency codes in [rules.ts](../core/rules.ts). Consider both “NZD 45” and “45 NZD”.
3. **Minutes 7–10.** Rerun the tests and add “45 points” as a negative control. Discuss why “45” alone is ambiguous.
