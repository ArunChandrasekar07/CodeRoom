import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";

let configured = false;

/** Use the locally bundled Monaco (the same instance y-monaco binds to) instead of the CDN copy. */
export function setupMonaco() {
  if (configured || typeof window === "undefined") return;
  configured = true;
  (self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
    getWorker(_: string, label: string) {
      if (label === "typescript" || label === "javascript") {
        return new Worker(new URL("monaco-editor/esm/vs/language/typescript/ts.worker.js", import.meta.url));
      }
      return new Worker(new URL("monaco-editor/esm/vs/editor/editor.worker.js", import.meta.url));
    },
  };
  loader.config({ monaco });
}

export function defineTheme(m: typeof monaco) {
  m.editor.defineTheme("coderoom", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "5b6275", fontStyle: "italic" },
      { token: "keyword", foreground: "a5b0ff" },
      { token: "string", foreground: "2dd4bf" },
      { token: "number", foreground: "fbbf24" },
    ],
    colors: {
      "editor.background": "#07080b",
      "editorGutter.background": "#07080b",
      "editor.lineHighlightBackground": "#0d0f14",
      "editorLineNumber.foreground": "#3a4052",
      "editorLineNumber.activeForeground": "#8b93a7",
      "editorCursor.foreground": "#7c8cff",
      "editor.selectionBackground": "#7c8cff33",
      "editorIndentGuide.background1": "#161a23",
      "scrollbarSlider.background": "#232838aa",
    },
  });
}

export const EDITOR_FONT = "JetBrains Mono, ui-monospace, Menlo, Consolas, monospace";
export { monaco };
