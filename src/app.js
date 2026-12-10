import "katex/dist/katex.min.css";
import renderMathInElement from "katex/contrib/auto-render";
import { mountApp } from "./ui.js";

renderMathInElement(document.body, {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false },
  ],
  throwOnError: false,
  strict: "warn",
  trust: false,
});

const app = mountApp(document);
// Useful for local debugging, without a second UI-specific state store.
if (import.meta.env.DEV) window.penroseMap = app;
