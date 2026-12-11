// Test-only: registers the loader that points @aihot/site at the English-edition copy. Run as
// `node --import ./tests/english-site/hook.ts`, before any module that reads the site is loaded.
import { register } from "node:module";

register("./loader.mjs", import.meta.url);
