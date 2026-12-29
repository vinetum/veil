import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/veil/" : "/",
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "language", test: /node_modules\/compromise\// }],
        },
      },
    },
  },
  worker: {
    format: "es",
    plugins: () => [
      {
        // The SDK optionally imports a second, 15 MB runtime. Veil only uses
        // its built-in SIMD engine. Do not ship an unused fallback engine.
        name: "builtin-inference-only",
        enforce: "pre",
        resolveId(id) {
          if (id === "onnxruntime-web/wasm") return "virtual:unused-ort";
        },
        load(id) {
          if (id === "virtual:unused-ort")
            return 'throw Error("Optional runtime disabled")';
        },
      },
    ],
  },
  plugins: [
    react(),
    {
      name: "production-csp",
      apply: "build",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            injectTo: "head-prepend",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content:
                "default-src 'none'; worker-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
            },
          },
        ];
      },
    },
  ],
}));
