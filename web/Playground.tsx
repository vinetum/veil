import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CodeXml,
  Copy,
  FileJson,
  FolderLock,
  Headset,
  Languages,
  Highlighter,
  KeyRound,
  LockKeyhole,
  PenLine,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  ChartNoAxesColumn,
  ScanText,
  Info,
} from "lucide-react";
import {
  InputError,
  limit,
  type Range,
  type Category,
  type Span,
} from "../core/detect";
import {
  labels,
  defaults,
  type Preferences,
  protect,
  type Policy,
  type Run,
} from "../core/protect";
import { buildRequest } from "../core/provider";
import { Controls, Changes } from "./Controls";
import { useDetection, currentStatus } from "./inference";
import { ResponsePanel } from "./ResponsePanel";

const examples = [
  {
    label: "Payment reminder",
    icon: ReceiptText,
    text: "Write a friendly payment reminder for John Smith at john@example.com. John Smith owes $4,250 on invoice INV-2048.",
  },
  {
    label: "Support ticket",
    icon: Headset,
    text: "Call Alex Rivera at (202) 555-0142 about ticket #318.",
  },
  {
    label: "Internal code name",
    icon: FolderLock,
    text: "Review the launch plan for Project Lantern.",
  },
  {
    label: "International",
    icon: Languages,
    text: "Call 李小明 at +86 10 5555 0123.",
  },
  {
    label: "Credential",
    icon: KeyRound,
    text: "Check the configuration with api_key=DEMO_VALUE_ONLY",
  },
  {
    label: "Clean prompt",
    icon: CodeXml,
    text: "How does a binary search work?",
  },
];
function scan(
  text: string,
  policy: Policy,
  manual: Range[],
  example: number,
  learned: Span[],
  preferences: Preferences,
) {
  const base = { text, policy, manual, example };
  try {
    return {
      ...base,
      run: text
        ? protect(text, policy, manual, learned, preferences)
        : undefined,
      error: "",
    };
  } catch (e) {
    return {
      ...base,
      run: undefined,
      error:
        e instanceof InputError
          ? e.message
          : "Unable to scan safely. Edit the prompt and retry.",
    };
  }
}
function highlight(text: string, spans: Span[]) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { type, start, end } of spans) {
    parts.push(
      text.slice(cursor, start),
      <mark key={start} className={type}>
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  return (
    <>
      {parts}
      {text.slice(cursor)}
      {"\n"}
    </>
  );
}
function Preview({ text }: { text: string }) {
  return (
    <div className="protected" data-testid="approved">
      {text.split(/(\[[A-Z]+_\d+_[A-F0-9]{8}\])/g).map((s, i) =>
        i % 2 ? (
          <mark key={i} className={s.slice(1, s.indexOf("_"))}>
            {s}
          </mark>
        ) : (
          s
        ),
      )}
    </div>
  );
}
const emptyStats = () => ({
  allow: 0,
  mask: 0,
  block: 0,
  types: {} as Run["counts"],
});
const emptyRange = { start: 0, end: 0 };
export function Playground() {
  const [draft, setDraft] = useState({ text: examples[0].text, example: 0 });
  const [manual, setManual] = useState<Range[]>([]);
  const [policy, setPolicy] = useState<Policy>("balanced");
  const [preferences, setPreferences] = useState(defaults);
  const [options, setOptions] = useState(false);
  const { text, example } = draft;
  const { model, pending, spans } = useDetection(
    draft,
    example === -1 ? 180 : 0,
  );
  const { run, error } = useMemo(
    () =>
      pending
        ? { run: undefined, error: "" }
        : scan(text, policy, manual, example, spans, preferences),
    [text, policy, manual, example, spans, preferences, pending],
  );
  const editor = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [selection, select] = useState(emptyRange);
  const [detail, show] = useState("");
  const [copyState, setCopy] = useState("");
  const version = useRef(0);
  const [stats, setStats] = useState(emptyStats);
  const counted = useRef(false);
  useEffect(() => {
    setCopy("");
    counted.current = false;
  }, [model.state]);
  const [statsOpen, toggleStats] = useState(false);
  function record(result = run) {
    if (!result || counted.current) return;
    counted.current = true;
    setStats((old) => {
      const types = { ...old.types };
      for (const [key, n] of Object.entries(result.counts)) {
        const type = key as Category;
        types[type] = (types[type] ?? 0) + n;
      }
      return { ...old, types, [result.decision]: old[result.decision] + 1 };
    });
  }
  useEffect(() => {
    if (example >= 0 && run?.decision === "block") record(run);
  }, [example, run]);
  function invalidate() {
    version.current++;
    counted.current = false;
    select(emptyRange);
    setCopy("");
  }
  function update(preferences: Preferences) {
    invalidate();
    setPreferences(preferences);
    if (detail !== "changes") show("");
  }
  function change(
    next: string,
    index = -1,
    marks: Range[] = [],
    mode = policy,
  ) {
    invalidate();
    if (next !== text || index !== example)
      setDraft({ text: next, example: index });
    setManual(marks);
    setPolicy(mode);
    setPreferences({
      ...preferences,
      ignored: [],
      disabled: preferences.disabled.filter(
        (c) => mode !== "strict" || !["AMOUNT", "PHONE"].includes(c),
      ),
    });
    show("");
  }
  function reset() {
    change("", -1, [], "balanced");
    setPreferences(defaults);
    setOptions(false);
    setStats(emptyStats());
    toggleStats(false);
    editor.current?.focus();
  }
  function toggle(name: string) {
    record();
    show(detail === name ? "" : name);
  }
  async function copy() {
    if (!run?.approved) return;
    const id = version.current;
    record();
    try {
      await navigator.clipboard.writeText(run.approved);
      if (id === version.current && model.state === currentStatus().state)
        setCopy("Copied");
    } catch {
      if (id === version.current && model.state === currentStatus().state)
        setCopy("failed");
    }
  }
  function readSelection() {
    const field = editor.current!;
    select({ start: field.selectionStart, end: field.selectionEnd });
  }
  const approved = run?.approved;
  const canMask = !!text.slice(selection.start, selection.end).trim();
  return (
    <>
      <div className="intro">
        <div>
          <h1>Prompt playground</h1>
          <p>
            <strong>Veil is experimental.</strong> Automatic detection can miss
            sensitive details.
          </p>
        </div>
        <div className="policy">
          <span>Policy</span>
          <div role="group" aria-label="Policy">
            {(["balanced", "strict"] as const).map((mode) => (
              <button
                key={mode}
                aria-pressed={policy === mode}
                onClick={() => {
                  if (mode !== policy) change(text, example, manual, mode);
                }}
              >
                {mode === "balanced" ? <ShieldCheck /> : <ShieldAlert />}
                {mode === "balanced" ? "Balanced" : "Strict"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="examples">
        <span>Examples</span>
        {examples.map(({ label, icon: Icon, text: sample }, i) => (
          <button
            aria-pressed={example === i}
            key={label}
            onClick={() => change(sample, i)}
          >
            <Icon />
            {label}
          </button>
        ))}
        <button className="reset" onClick={reset}>
          <RotateCcw />
          Reset
        </button>
      </div>
      <Controls
        preferences={preferences}
        policy={policy}
        update={update}
        model={model}
        open={options}
        onToggle={() => setOptions(!options)}
      />
      {run?.findings.some((f) => f.action === "visible") && (
        <p className="notice" role="alert">
          Some findings are visible in the preview. Review exclusions before
          sharing.
        </p>
      )}
      <div className="workspace">
        <div className="panes">
          <section className="pane">
            <div className="paneHead">
              <h2>
                <PenLine />
                Your prompt
              </h2>
              <small className={text.length > limit ? "danger" : ""}>
                {text.length} / 4,000
              </small>
            </div>
            <div className="field">
              <div className="mirror" ref={mirror} aria-hidden="true">
                {highlight(text, run?.spans ?? [])}
              </div>
              <textarea
                aria-label="Your prompt"
                ref={editor}
                value={text}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="Type or paste a fictional prompt…"
                onChange={(e) => change(e.target.value)}
                onSelect={readSelection}
                onScroll={(e) => {
                  mirror.current!.scrollTop = e.currentTarget.scrollTop;
                }}
              />
            </div>
            <div className="legend">
              {run?.spans.length
                ? Object.keys(run.counts).map((type) => (
                    <span key={type}>
                      <i className={type} />
                      {labels[type as Category]}
                    </span>
                  ))
                : pending
                  ? "Checking for sensitive text…"
                  : example === 2
                    ? "Select “Project Lantern” to mask it manually."
                    : text
                      ? "No highlighted spans"
                      : "Choose an example or start typing."}
            </div>
            <div className="bar">
              <button
                className="outline"
                disabled={!canMask}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => change(text, example, [...manual, selection])}
              >
                <Highlighter />
                Mask selection
              </button>
              {manual.length ? (
                <button onClick={() => change(text, example)}>
                  Clear marks
                </button>
              ) : (
                <span>
                  {canMask
                    ? "Ready to mark"
                    : "Select text to mask it manually"}
                </span>
              )}
            </div>
          </section>
          <div className="direction">
            <ArrowRight />
          </div>
          <section className="pane preview">
            <div className="paneHead">
              <h2>
                <ShieldCheck />
                Provider preview
              </h2>
              {run && (
                <span className={"badge " + run.decision}>
                  <i />
                  {run.decision === "mask"
                    ? "Masked"
                    : run.decision === "block"
                      ? "Blocked"
                      : "Allowed"}
                </span>
              )}
            </div>
            <div className="output" aria-live="polite">
              {pending ? (
                <p role="status">Checking locally…</p>
              ) : approved ? (
                <Preview text={approved} />
              ) : (
                <div className={text ? "danger" : ""}>
                  <strong>
                    {text
                      ? "No request created"
                      : "Your protected prompt will appear here."}
                  </strong>
                  <p>{error || run?.reason}</p>
                </div>
              )}
            </div>
            <div className="counts" role="status">
              {run && (
                <>
                  {run.decision === "allow" ? (
                    run.reason
                  ) : (
                    <>
                      <b>{run.spans.length}</b>{" "}
                      {run.spans.length === 1 ? "match" : "matches"} <em>·</em>{" "}
                      <b>{run.values.size}</b> unique{" "}
                      {run.values.size === 1 ? "replacement" : "replacements"}
                    </>
                  )}
                </>
              )}
            </div>
            <div className="bar">
              <button className="outline" disabled={!approved} onClick={copy}>
                {copyState === "Copied" ? <Check /> : <Copy />}
                <span aria-live="polite">
                  {copyState === "Copied" ? "Copied" : "Copy protected"}
                </span>
              </button>
              <button
                aria-expanded={detail === "json"}
                onClick={() => toggle("json")}
                disabled={!approved}
              >
                <FileJson />
                Request JSON
                <ChevronDown />
              </button>
            </div>
          </section>
        </div>
        {copyState === "failed" && approved && (
          <div className="expanded" role="alert">
            Clipboard unavailable. Select the protected text below and copy
            manually.
            <textarea
              readOnly
              spellCheck={false}
              autoComplete="off"
              aria-label="Protected text to copy"
              value={approved}
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
        {detail === "json" && approved && (
          <pre className="expanded">
            {JSON.stringify(buildRequest(approved), null, 2)}
          </pre>
        )}
      </div>
      <div className="review">
        <button
          disabled={!run}
          aria-expanded={detail === "changes"}
          onClick={() => toggle("changes")}
        >
          <ScanText />
          What changed?
          <ChevronDown />
        </button>
        <span>
          <Info />
          Review the protected text before sharing it.
        </span>
      </div>
      {detail === "changes" && run && (
        <Changes
          run={run}
          text={text}
          preferences={preferences}
          update={update}
        />
      )}
      <ResponsePanel
        key={version.current + model.state}
        run={run}
        onReview={() => record()}
      />
      <div className="foot">
        <span>
          <LockKeyhole />
          Use fictional data only. Scanning and simulation stay in this tab.
        </span>
        <button
          aria-expanded={statsOpen}
          onClick={() => toggleStats(!statsOpen)}
        >
          <ChartNoAxesColumn />
          Session stats
          <ChevronDown />
        </button>
      </div>
      {statsOpen && (
        <div className="expanded">
          <b>
            Allow {stats.allow} · Mask {stats.mask} · Block {stats.block}
          </b>
          <p>
            {Object.entries(stats.types)
              .map(([k, n]) => labels[k as Category] + " " + n)
              .join(" · ") || "No findings counted yet."}
          </p>
          Counts each version once on inspection, copy or reply, plus blocked
          examples. Live typing alone doesn’t count.
        </div>
      )}
    </>
  );
}
