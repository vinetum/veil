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
import { Evaluation } from "./Evaluation";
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
        intercept ChatGPT. The simulator generates a reply locally without
        calling a chat service.
      </p>
      <section className="paper">
        <h2>
          <ScanText /> Find sensitive spans
        </h2>
        <p>
          Veil V2 loads a multilingual PII model and tokenizer from this site
          (7.92 MB). A web worker checks the words around each piece of text on
          this device. Compromise adds name, organization and place clues. Rules
          check labels, formats and card checksums. If the model fails, only
          rules and heuristics remain.
        </p>
        <h2>
          <ListChecks /> Review the policy
        </h2>
        <p>
          Open What changed? to inspect each finding. Keep visible excludes a
          false positive from this prompt. Categories lets you turn off optional
          masks. Select missed text and choose Mask selection. Overlaps are
          covered in full. Any blocking match stops the request. Repeated exact
          values of the same type share a token in one run.
        </p>
        <p>
          General uses the table below. Financial also blocks amounts,
          Healthcare blocks medical findings and birth dates, and Developer
          blocks IPs and employee IDs. Strict adds phone and amount blocks to
          any preset. Selecting a preset restores all categories.
        </p>
        <p>
          Medical checks cover record IDs and a small list of labeled
          conditions. Names, unfamiliar address formats, non-English labels and
          other details can slip through. A checksum cannot confirm that a card
          is real.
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
          Veil is experimental. Automatic detection is imperfect. Review
          protected text before sharing. Undetected text and surrounding context
          remain visible. Clipboard history and browser extensions may retain
          data. Reset clears this interface without guaranteeing secure erasure,
          anonymity or compliance.
        </p>
        <p>
          The local detector uses{" "}
          <a href={import.meta.env.BASE_URL + "NOTICE.txt"}>
            Newmean PII Small
          </a>{" "}
          under the{" "}
          <a href={import.meta.env.BASE_URL + "LICENSE.txt"}>
            Apache 2.0 license
          </a>
          . Developers can run the separate{" "}
          <a href="https://github.com/vinetum/veil#local-gateway">
            loopback gateway
          </a>{" "}
          with the same simulator or opt into local Ollama.
        </p>
      </section>
    </article>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
