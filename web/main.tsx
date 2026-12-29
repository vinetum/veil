import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ShieldCheck,
  ScanText,
  ListChecks,
  Eye,
} from "lucide-react";
import { Playground } from "./Playground";
import report from "../eval/report.json";
import { labels, policies } from "../core/protect";
import { categories } from "../core/detect";
import "./style.css";

const tabs = {
  playground: "Playground",
  how: "How it works",
  evaluation: "Evaluation",
};
const current = () =>
  Object.hasOwn(tabs, location.hash.slice(1))
    ? location.hash.slice(1)
    : "playground";
function App() {
  const [page, setPage] = useState(current);
  useEffect(() => {
    const navigate = () => {
      setPage(current());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  return (
    <>
      <header>
        <div className="wrap header">
          <a className="brand" href="#playground">
            <img
              src={import.meta.env.BASE_URL + "veil.svg"}
              width="34"
              height="34"
              alt=""
            />
            Veil<span>Prompt privacy gateway</span>
          </a>
          <nav>
            {Object.entries(tabs).map(([key, title]) => (
              <a
                key={key}
                href={"#" + key}
                aria-current={page === key ? "page" : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
          <div className="links">
            <span className="local">
              <i />
              Local only
            </span>
            <a
              href="https://github.com/vinetum/veil"
              target="_blank"
              rel="noreferrer"
            >
              GitHub <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div hidden={page !== "playground"}>
          <Playground />
        </div>
        {page === "how" && <How />}
        {page === "evaluation" && <Evaluation />}
      </main>
    </>
  );
}

function How() {
  return (
    <article>
      <h1>How it works</h1>
      <p>
        Veil checks what you type here in this tab. It can’t see other apps or
        intercept ChatGPT. The simulator never contacts a model.
      </p>
      <section className="paper">
        <h2>
          <ScanText /> Find sensitive spans
        </h2>
        <p>
          Compromise estimates English names. Patterns match common email
          addresses, ten-digit US phones with optional +1, numeric $ or USD
          amounts, nine-digit SSN shapes and labeled assignments such as
          api_key=DEMO_VALUE_ONLY. Unusual formats and context can slip through.
        </p>
        <h2>
          <ListChecks /> Review the policy
        </h2>
        <p>
          Select missed text and choose Mask selection. Overlaps are covered in
          full. Any blocking match stops the request. Repeated exact values of
          the same type share a token in one run.
        </p>
        <table>
          <thead>
            <tr>
              <th>Finding</th>
              <th>Balanced</th>
              <th>Strict</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((type) => (
              <tr key={type}>
                <td>{labels[type]}</td>
                <td>{policies.balanced[type]}</td>
                <td>{policies.strict[type]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>
          <Eye /> Check the reply before revealing
        </h2>
        <p>
          Simulate a reply or paste one with the exact placeholders. Veil checks
          tokens and looks for new sensitive text. Select only the values you
          trust the reply to use. A misleading reply can put a valid token in
          the wrong context.
        </p>
        <p>
          Prompts and replies are limited to 4,000 UTF-16 units each. Editing
          the prompt clears manual marks. Changing the prompt, marks or policy
          discards the reply and in-memory map. Random suffixes distinguish runs
          and provide no authentication.
        </p>
        <h2>
          <ShieldCheck /> Keep examples fictional
        </h2>
        <p>
          Review every outgoing prompt. Undetected text and surrounding context
          remain visible. Clipboard history and browser extensions may retain
          data. Reset clears this interface without guaranteeing secure erasure,
          anonymity or compliance.
        </p>
        <p>
          Developers can run the separate{" "}
          <a href="https://github.com/vinetum/veil#local-gateway">
            loopback gateway
          </a>{" "}
          with the same simulator or opt into local Ollama.
        </p>
      </section>
    </article>
  );
}

function Evaluation() {
  const pct = (x: number) => (100 * x).toFixed(1) + "%";
  return (
    <article>
      <h1>Evaluation</h1>
      <p>
        {report.size} hand-labeled fictional prompts. This small synthetic
        regression set measures exact category and span matches. It does not
        establish real-world accuracy.
      </p>
      <section className="paper">
        <h2>Detection results</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Category",
                  "TP",
                  "FP",
                  "FN",
                  "Precision",
                  "Recall",
                  "F1",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[{ type: "Overall", ...report.overall }, ...report.byType].map(
                (r) => (
                  <tr key={r.type}>
                    <td>{r.type}</td>
                    <td>{r.tp}</td>
                    <td>{r.fp}</td>
                    <td>{r.fn}</td>
                    <td>{pct(r.precision)}</td>
                    <td>{pct(r.recall)}</td>
                    <td>{pct(r.f1)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
        <p>
          TP counts exact matches, FP counts extra detections and FN counts
          misses. A boundary error counts as both an extra and a miss. Zero
          denominators score zero.
        </p>
        <p>
          {report.cleanFlagged} of {report.clean} clean prompts were flagged,
          with {report.cleanFalsePositives} extra findings. A product named
          Alice can look like a person.
        </p>
        <h2>Block decisions</h2>
        {(["balanced", "strict"] as const).map((k) => (
          <p key={k}>
            <b>{k === "balanced" ? "Balanced" : "Strict"}</b> ·{" "}
            {report[k].correct}/{report.size} correct · {report[k].missed}{" "}
            missed · {report[k].extra} unnecessary
          </p>
        ))}
        <p>
          Written amounts like “thirty dollars” can pass through Strict. Always
          review the text. Run <code>npm run evaluate</code> to regenerate this
          report.
        </p>
      </section>
    </article>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
