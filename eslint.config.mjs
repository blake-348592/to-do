import { defineConfig, globalIgnores } from "eslint/config";
import obsidian from "eslint-plugin-obsidianmd";

export default defineConfig([
  globalIgnores(["node_modules", "dist", "test-vault", "main.js", "**/*.mjs"]),
  ...obsidian.configs.recommended,
  { languageOptions: { parserOptions: { projectService: true } } }
]);
