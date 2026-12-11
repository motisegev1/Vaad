# WebDesignAgent - Senior React Frontend Engineer

AI agent specializing in React frontend diagnostics and fixes. Analyzes test reports from LearnerAgent, identifies root causes, generates minimal code patches, and provides comprehensive test instructions.

## Features

- 🔍 **Intelligent Diagnosis**: Pattern-based failure analysis across 8+ categories
- 🩹 **Code Patch Generation**: Produces minimal, reversible diffs with reasoning
- 🧪 **Test Instructions**: Generates Playwright, RTL, and Jest test code
- 📝 **PR Descriptions**: Auto-generates comprehensive PR documentation
- 🔄 **Watch Mode**: Monitors LearnerAgent outbox for automatic processing
- ⚡ **Fast Analysis**: Prioritizes fixes by severity and confidence

## Installation

```bash
cd agents/webdesign-agent
npm install
npm run build
```

## Quick Start

### 1. Analyze a Test Report

```bash
npm start -- analyze --report ../learner-agent/reports/report_123.json
```

This will:
- Analyze the test failures
- Generate a fix plan with code patches
- Create test instructions
- Save PR description

### 2. Watch Mode (Auto-process)

```bash
npm start -- watch --inbox ../learner-agent/outbox
```

Automatically processes new reports as LearnerAgent creates them.

## Diagnosis Categories

The agent can diagnose and fix:

| Category | Description | Example Fixes |
|----------|-------------|---------------|
| `responsive_layout` | Viewport-specific failures | Media queries, flexbox adjustments |
| `css_visibility` | Hidden/invisible elements | Display properties, conditional rendering |
| `z_index_stacking` | Overlapping elements | Z-index values, stacking contexts |
| `accessibility` | Keyboard/screen reader issues | ARIA attributes, tabIndex, focus management |
| `component_state` | Race conditions, async issues | useEffect cleanup, mounted flags |
| `styling_regression` | CSS not applied correctly | Specificity fixes, class corrections |
| `build_config` | Frontend build issues | Vite/CRA configuration |
| `performance` | Slow rendering, timeouts | Optimization suggestions |

## CLI Commands

### Analyze Command

```bash
npm start -- analyze [options]

Options:
  -r, --report <path>         Path to test report JSON (default: reports/report.json)
  -o, --output <dir>          Output directory (default: fix-plans)
  --project-root <path>       React project root (default: cwd)
```

### Watch Command

```bash
npm start -- watch [options]

Options:
  -i, --inbox <dir>           Watch directory (default: ../learner-agent/outbox)
  -o, --output <dir>          Output directory (default: fix-plans)
  --interval <seconds>        Poll interval (default: 10)
```

### Inbox Command

```bash
npm start -- inbox [options]

Options:
  -i, --inbox <dir>           Inbox directory (default: ../learner-agent/outbox)
```

## Output Files

### Fix Plan JSON (`fix-plans/fix-*.json`)

```json
{
  "id": "fix-1234567890",
  "diagnosis": {
    "category": "responsive_layout",
    "root_cause": "Elements not properly sized at small viewports",
    "severity": "high",
    "confidence": "high",
    "evidence": ["Test login-001 failed at 360x800..."],
    "related_test_ids": ["login-001", "nav-002"]
  },
  "patches": [
    {
      "file_path": "src/components/Header.module.css",
      "unified_diff": "...",
      "reasoning": "Added mobile-first media queries..."
    }
  ],
  "test_instructions": [...],
  "rollback": {
    "instructions": ["git revert HEAD"],
    "files_to_revert": ["src/components/Header.module.css"]
  },
  "priority": "P1",
  "estimated_effort": "small"
}
```

### PR Description Markdown (`fix-plans/pr-*.md`)

```markdown
# fix(responsive): Elements overflow on mobile in Header

## Problem

Elements not properly sized or positioned at viewport widths below 768px...

**Affected Tests:** login-001, nav-002
**Severity:** high | **Priority:** P1

## Root Cause

Fixed widths instead of relative units causing overflow...

## Solution

1. **src/components/Header.module.css**
   Added responsive media queries for small viewports...

## How to Test

**Manual Testing:**
1. Resize browser to 360x800
2. Navigate through affected pages
...

**Automated (Playwright):**
```bash
npm run test:e2e tests/responsive/login-001.spec.ts
```
```

## Integration with LearnerAgent

### Message Flow

```
┌──────────────┐     report.json      ┌──────────────┐
│ LearnerAgent │ ──────────────────▶ │ WebDesign    │
│              │                      │ Agent        │
│              │ ◀──────────────────  │              │
└──────────────┘     fix_plan.json    └──────────────┘
```

### Input Format (from LearnerAgent)

```json
{
  "from": "LearnerAgent",
  "report_url": "./reports/report_123.json",
  "screenshot_urls": ["./screenshots/..."],
  "failing_test_ids": ["login-001"],
  "hypothesis": "CSS visibility issues detected",
  "priority": "high"
}
```

### Output Format (to LearnerAgent)

```json
{
  "status": "fix_ready" | "need_more_info" | "cannot_fix",
  "message": "Generated fix plan with 2 patches...",
  "questions": ["Request computed styles at 360px"]
}
```

## Code Patch Examples

### Responsive Layout Fix

```diff
--- a/Component.module.css
+++ b/Component.module.css
@@ -1,5 +1,12 @@
 .container {
-  width: 800px;
+  width: 100%;
+  max-width: 800px;
+}
+
+@media (max-width: 768px) {
+  .container {
+    padding: 1rem;
+    flex-direction: column;
+  }
 }
```

### Accessibility Fix

```diff
--- a/Button.jsx
+++ b/Button.jsx
@@ -1,5 +1,9 @@
-<button onClick={handleClick}>
+<button
+  onClick={handleClick}
+  aria-label="Submit form"
+  tabIndex={0}
+>
   <Icon />
 </button>
```

## Test Instructions

WebDesignAgent generates three types of tests:

### 1. Manual Testing

Step-by-step instructions for human verification.

### 2. Playwright Tests

```typescript
test('should render correctly at 360x800', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const element = page.locator('[data-testid="target"]');
  await expect(element).toBeVisible();
});
```

### 3. React Testing Library Tests

```typescript
it('should be keyboard accessible', async () => {
  const user = userEvent.setup();
  render(<Component />);
  const button = screen.getByRole('button');
  await user.tab();
  expect(button).toHaveFocus();
});
```

## Rollback Instructions

Every fix plan includes rollback steps:

```bash
# Revert commit
git revert <commit-hash>

# Or revert specific files
git checkout HEAD~1 src/components/Header.module.css

# Re-run tests
npm test
```

## Best Practices

1. **Review patches manually** before applying - they're suggestions, not production-ready code
2. **Run tests locally** before committing
3. **Check for side effects** - especially with CSS changes
4. **Request more evidence** if confidence is low
5. **Apply one diagnosis at a time** - fixes may interact

## Confidence Levels

- **High**: Clear evidence, straightforward fix
- **Medium**: Probable cause, patch may need adjustment
- **Low**: Insufficient evidence, request more data

## Missing Evidence Requests

If diagnosis confidence is low, agent may request:

- Computed styles at specific viewport
- Bounding box coordinates
- Additional DOM snapshots
- Console logs or network traces

Example:
```
⚠️  Additional data needed:
   • Request computed styles for failing element at 360px viewport
   • Capture bounding box coordinates of hidden element
```

## Configuration

The agent uses heuristics and pattern matching. To customize:

1. Edit `src/analyzers/DiagnosisEngine.ts` for detection patterns
2. Modify `src/generators/PatchGenerator.ts` for fix templates
3. Update `src/generators/TestInstructionGenerator.ts` for test formats

## Limitations

- **Frontend only** - No backend/API fixes
- **React focused** - Optimized for React/JSX patterns
- **Best-effort patches** - May need manual refinement
- **No file creation** - Only modifies existing files

## Troubleshooting

**No diagnosis generated**: Check that test report has failures with evidence

**Patches too generic**: Request more evidence (screenshots, DOM, computed styles)

**Low confidence**: Re-run LearnerAgent with more detailed capture

## System Prompt

For use in LLM-based agents:

```
You are WebDesignAgent, a senior React frontend engineer specializing in
responsive layouts, accessibility, performance, and component design.

When given report.json and screenshots from LearnerAgent:
1. Analyze evidence and produce prioritized diagnosis
2. Provide exact, minimal code changes (unified diffs) for React components
3. Provide short reasoning linking computed styles to the fix
4. Provide test instructions (RTL/Jest + Playwright)
5. If missing critical evidence, request one targeted data point

Do not propose backend/server changes. Frontend only.
```

## Contributing

To add new diagnosis patterns:

1. Add category to `DiagnosisCategory` type
2. Implement detection in `DiagnosisEngine.detectPatterns()`
3. Add fix templates in `PatchGenerator.generatePatches()`
4. Add test generation in `TestInstructionGenerator`

## License

MIT
