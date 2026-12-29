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
                "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
            },
          },
        ];
      },
    },
  ],
}));
