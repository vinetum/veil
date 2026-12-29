# Follow one prompt through Veil

Start with `npm run dev`. The payment reminder in [Playground.tsx](../web/Playground.tsx) contains two copies of John Smith, one email address, one amount and an invoice number.

1. **Find positions.** `scan` calls `protect`, which calls [detect](../core/detect.ts). Compromise recognizes names. Regular expressions recognize the email and amount. The first name occupies offsets [38, 48). Like Java’s `substring(38, 48)`, JavaScript’s `slice(38, 48)` stops before position 48. An emoji can occupy two UTF-16 units.
2. **Decide first.** [applyPolicy](../core/protect.ts) checks all candidates. Balanced masks these four. Strict blocks the amount. If a manual selection covers a credential, checking only the selection could hide the reason to block. That is why the policy runs before `resolveOverlaps` merges each connected group into its full range.
3. **Build a new string.** `protect` walks from left to right, appending untouched text and a token for each span. A Map works like Java’s HashMap. The second occurrence of the same name reuses its token, giving four matches and three replacements. A second Map goes from token back to value and stays with this run.
4. **Cross the boundary.** [buildRequest](../core/provider.ts) receives only the approved string. The simulator sees the payment instructions, placeholder types, repeated person token and INV-2048. It cannot read the original email, name, amount or reverse map. The separate [gateway](../gateway/server.ts) enforces the same decision before calling a provider.
5. **Check the reply.** [ResponsePanel](../web/ResponsePanel.tsx) calls `validateReply`. It checks tokens against this run and scans the surrounding text. Missing tokens are reported. Select a token and click **Reveal selected** to call `restore`. A single replacement pass prevents inserted values from being interpreted again.

## Two mistakes to remember

- A **false positive** occurs when “The product is called Alice” gets a person mask. The name heuristic cannot reliably distinguish products from people.
- A **false negative** occurs when “thirty dollars” reaches the provider under Strict. The currency rule looks for numbers. Select the phrase manually or remove it. Manual masking does not turn an undetected amount into a Strict block.

## A 45-second demo

| Time | Action and talking point |
| --- | --- |
| 0–10 s | Point out four highlights and three tokens. Both names share an identifier. |
| 10–18 s | Open **Request JSON**. The invoice reference is still visible. |
| 18–30 s | Click **Simulate reply**, check only the person and reveal it. The amount stays masked. |
| 30–37 s | Choose **Strict**. The reply disappears and the amount blocks the request. |
| 37–45 s | Choose **Internal code name**, select “Project Lantern” and click **Mask selection**. |

## Five interview questions

1. **Why store offsets?** They preserve punctuation and let us replace exactly the matched occurrences, including repeated text.
2. **Does a random suffix prove authenticity?** No. It reduces accidental reuse across requests. Membership in the current map controls which values can be revealed.
3. **How do you know blocking stops the provider?** [Gateway tests](../tests/gateway.test.ts) send HTTP requests and assert that a provider spy received zero calls for blocked or invalid inputs.
4. **Why can a valid reply still be dangerous?** A model can put a real token beside a misleading claim. The validator checks syntax and membership, not intent.
5. **How do you measure a boundary mistake?** Only an exact type and range earns a true positive. A partial match adds a false positive for the prediction and a false negative for the missed label.

## Ten-minute exercise

Add a pattern for a US dollar amount written as `45 dollars`.

1. **Minutes 0–3.** Add this case to [core.test.ts](../tests/core.test.ts) and run `npm test`. Confirm it fails because the phrase passes through.

   ```ts
   it("recognizes a numeric dollar phrase", () => {
     const run = protect("Refund 45 dollars.", "balanced")
     expect([...run.values.values()]).toEqual(["45 dollars"])
     expect(protect("Refund 45 dollars.", "strict").decision).toBe("block")
   })
   ```

2. **Minutes 3–7.** In [detect.ts](../core/detect.ts), extend the trailing USD alternative of the AMOUNT pattern. Replace `\s+USD\b` with `\s+(?:USD|dollars?)\b`. The existing policy table already knows what to do with AMOUNT.
3. **Minutes 7–10.** Rerun `npm test` and `npm run evaluate`. Try “45 points” as a negative control. Explain why the written amount “thirty dollars” still needs a different approach.
