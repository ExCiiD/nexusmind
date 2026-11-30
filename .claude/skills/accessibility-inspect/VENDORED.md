# Vendored skill

- Source: https://github.com/AccessLint/skills (commit d460dab, 29/11/2026), license MIT (plugin.json).
- Copied: `plugins/accesslint/skills/accessibility-inspect/` and `skills/shared/methodology.md` (moved to `references/`, link updated).
- Left out on purpose: the `accessibility-scan`, `accessibility-diff`, `accessibility-fix` and `accessibility-audit` skills and the plugin's `.mcp.json`. They run `npx -y @accesslint/*@latest` (unpinned npm code) on every use. Installing them needs the user's go.
- In this project, drive the page with the built-in browser (`mcp__Claude_Browser__*`) instead of `chrome-devtools-mcp`.
