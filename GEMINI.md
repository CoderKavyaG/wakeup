# Wakeup Developer OS — Project Rules

## Mandatory Design System Gate

Before creating or modifying **any** layout, widget, modal, filter bar, badge, list item, or UI element in this repository:

1. **Read and follow the `wakeup-design-system` skill** at `.agents/skills/wakeup-design-system/SKILL.md`.
2. **Verify design alignment** against the skill's surface hierarchy (`#070709`, `#0a0a0f`, `#0d0d10`, `#0f0f11`), border tokens (`border-white/[0.04]` to `border-white/10`), typography (`Satoshi` / `font-mono` micro-labels), segmented pill toggles, and compact icon filter patterns.
3. **Preserve widget isolation**: When working on a specific widget, keep changes scoped to that widget and its direct API/store logic so unrelated widgets and `WidgetShell` are not affected.
4. **Verify after edits**: Run `npx tsc --noEmit` after UI or API changes to ensure zero TypeScript regressions.
