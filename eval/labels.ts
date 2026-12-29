import { categories, type Category, type Span } from "../core/detect.ts";
export const types = categories.filter((c) => c !== "MANUAL");
export function parse(line: string) {
  let text = "",
    cursor = 0;
  const expected: Span[] = [];
  for (const match of line.matchAll(/\{([A-Z]+):([^{}]+)\}/g)) {
    text += line.slice(cursor, match.index);
    const type = match[1] as Category;
    const value = match[2];
    if (
      type === "MANUAL" ||
      !types.includes(type) ||
      !value.trim() ||
      value !== value.trim()
    )
      throw Error("Bad label");
    expected.push({
      type,
      start: text.length,
      end: text.length + value.length,
    });
    text += value;
    cursor = match.index + match[0].length;
  }
  text += line.slice(cursor);
  if (/[{}]/.test(text) || !text.trim()) throw Error("Invalid fixture");
  return { text, expected };
}
