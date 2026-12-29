import { useDetection } from "./inference";
import { useMemo, useState } from "react";
import {
  MessageSquareText,
  ClipboardPaste,
  Sparkles,
  Eye,
  EyeOff,
} from "lucide-react";
import { simulate, buildRequest } from "../core/provider";
import {
  replyContext,
  restore,
  validateReply,
  type Run,
} from "../core/protect";

export function ResponsePanel({
  run,
  onReview,
}: {
  run?: Run;
  onReview: () => void;
}) {
  const [source, setSource] = useState("");
  const [reply, setReply] = useState("");
  const [selected, choose] = useState<string[]>([]);
  const [revealed, reveal] = useState("");
  const context = useMemo(() => ({ text: replyContext(reply) }), [reply]);
  const { pending, spans } = useDetection(
    context,
    source === "Simulated reply" ? 0 : 180,
  );
  const validation =
    reply && run && !pending ? validateReply(reply, run.values, spans) : null;
  function edit(value: string) {
    setReply(value);
    choose([]);
    reveal("");
  }
  function start(simulated: boolean) {
    if (!run?.approved) return;
    onReview();
    setSource(simulated ? "Simulated reply" : "Pasted reply");
    edit(simulated ? simulate(buildRequest(run.approved)) : "");
  }
  return (
    <section className="response">
      <div className="replyTop">
        <div className="replyIntro">
          <div className="bigIcon">
            <MessageSquareText />
          </div>
          <div>
            <h2>Provider reply</h2>
            <p>Simulate a response or paste one to reveal selected values.</p>
          </div>
        </div>
        <div className="actions">
          <button disabled={!run?.approved} onClick={() => start(false)}>
            <ClipboardPaste />
            Paste reply
          </button>
          <button
            className="primary"
            disabled={!run?.approved}
            onClick={() => start(true)}
          >
            <Sparkles />
            Simulate reply
          </button>
        </div>
      </div>
      {source && run && (
        <div className="replyBody">
          <label>
            {source}
            <textarea
              key={source}
              autoFocus={source === "Pasted reply"}
              readOnly={source === "Simulated reply"}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              placeholder="Paste a reply with this run’s exact tokens…"
              value={reply}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <div role="status">
            {pending && <p>Checking reply locally…</p>}
            {validation?.error && <p className="danger">{validation.error}</p>}
            {!!validation?.missing && (
              <p className="warning">
                {validation.missing} expected token(s) missing. Only present
                tokens can be revealed.
              </p>
            )}
          </div>
          {!!validation?.tokens.length && (
            <>
              <p>
                Check the context before revealing. A reply can use a valid
                token in a misleading way.
              </p>
              <div className="choices">
                {validation.tokens.map((token) => (
                  <label key={token}>
                    <input
                      type="checkbox"
                      checked={selected.includes(token)}
                      onChange={(e) => {
                        reveal("");
                        choose(
                          e.target.checked
                            ? [...selected, token]
                            : selected.filter((t) => t !== token),
                        );
                      }}
                    />
                    {token}
                  </label>
                ))}
              </div>
              <button
                className="primary"
                disabled={!selected.length}
                onClick={() =>
                  reveal(
                    revealed ? "" : restore(reply, run.values, selected, spans),
                  )
                }
              >
                {revealed ? <EyeOff /> : <Eye />}
                {revealed ? "Hide values" : "Reveal selected"}
              </button>
              {revealed && (
                <pre className="restored" aria-live="polite">
                  {revealed}
                </pre>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
