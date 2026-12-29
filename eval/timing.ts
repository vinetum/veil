export function summarize(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number) =>
    Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
  return { n: sorted.length, p50: at(0.5), p95: at(0.95) };
}
