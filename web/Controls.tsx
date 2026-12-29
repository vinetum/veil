import { Cpu, SlidersHorizontal, ChevronDown } from "lucide-react";
import { categories, type Category } from "../core/detect";
import {
  blocks,
  labels,
  presets,
  findingKey,
  defaults,
  type Preset,
  type Policy,
  type Preferences,
  type Run,
} from "../core/protect";
import type { Status } from "./inference";

type Props = {
  preferences: Preferences;
  policy: Policy;
  update: (p: Preferences) => void;
};
function toggle<T>(items: T[], item: T) {
  return items.includes(item)
    ? items.filter((i) => i !== item)
    : [...items, item];
}
export function Controls({
  preferences,
  policy,
  update,
  model,
  open,
  onToggle,
}: Props & { model: Status; open: boolean; onToggle: () => void }) {
  const { preset, disabled } = preferences;
  const locked = (c: Category) => blocks(c, policy, preset);
  return (
    <>
      <div className="settings">
        <label>
          Preset{" "}
          <select
            value={preset}
            onChange={(e) =>
              update({ ...defaults, preset: e.target.value as Preset })
            }
          >
            {Object.entries(presets).map(([id, item]) => (
              <option key={id} value={id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          aria-expanded={open}
          aria-controls="categories"
          onClick={onToggle}
        >
          <SlidersHorizontal />
          Categories{disabled.length ? " (" + disabled.length + " off)" : ""}
          <ChevronDown />
        </button>
        <span role="status" className={"model " + model.state}>
          <Cpu />
          {model.state === "failed"
            ? "Reduced detection · Rules only"
            : model.state === "ready"
              ? "Local model ready"
              : model.progress === 99
                ? "Starting local model…"
                : "Loading local model · " + model.progress + "%"}
        </span>
      </div>
      {model.state === "failed" && (
        <p className="notice" role="alert">
          The local model is unavailable. Names and other details may be missed.
          Check every value manually or reload to retry.
        </p>
      )}
      {preset !== "general" && (
        <p className="presetNote">
          {presets[preset].name} · {presets[preset].help}
        </p>
      )}
      <section id="categories" hidden={!open} className="expanded">
        <b>Choose what to protect</b>
        <p>
          {presets.general.help} {preset !== "general" && presets[preset].help}{" "}
          {policy === "strict" && "Strict also blocks phones and amounts."}{" "}
          Blocks are locked. Overlapping matches stay masked if any matching
          category is on. Turning a category off can expose its values. Changing
          presets resets your choices.
        </p>
        <div className="categoryGrid">
          {categories
            .filter((type) => type !== "MANUAL")
            .map((type) => (
              <label key={type}>
                <input
                  type="checkbox"
                  disabled={locked(type)}
                  checked={locked(type) || !disabled.includes(type)}
                  onChange={() =>
                    update({
                      ...preferences,
                      ignored: [],
                      disabled: toggle(disabled, type),
                    })
                  }
                />
                {labels[type]} {locked(type) && <small>Block</small>}
              </label>
            ))}
        </div>
      </section>
    </>
  );
}
export function Changes({
  run,
  preferences,
  update,
  text,
}: { run: Run; text: string } & Omit<Props, "policy">) {
  return (
    <section className="expanded" aria-label="Review findings">
      <b>{run.reason}</b>
      <p>
        Keep visible removes a mask for this occurrence. Its original text will
        appear in the provider preview. Blocks and manual selections stay
        protected.
      </p>
      {run.findings.map((f) => {
        const id = findingKey(f);

        return (
          <div className="finding" key={id}>
            <div>
              <span>
                <i className={f.type} />
                <b>{labels[f.type]}</b> · {f.action}
              </span>
              <div className="sample">{text.slice(f.start, f.end)}</div>
            </div>
            <div>
              {f.reasons.map((reason) => (
                <span key={reason}>{reason}</span>
              ))}
            </div>
            {f.locked ? (
              <strong>
                {f.action === "block" ? "Blocked" : "Manual mask"}
              </strong>
            ) : preferences.disabled.includes(f.type) ? (
              <strong>Category off</strong>
            ) : (
              <button
                className="outline"
                onClick={() =>
                  update({
                    ...preferences,
                    ignored: toggle(preferences.ignored, id),
                  })
                }
              >
                {f.action === "visible" ? "Mask again" : "Keep visible"}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
