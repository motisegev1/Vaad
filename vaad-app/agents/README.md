# Agents - Automated Testing & Fix System

A two-agent system for automated React UI testing and intelligent fix generation.

## Architecture

```
┌─────────────────┐         ┌──────────────────┐
│  LearnerAgent   │ ──────▶ │ WebDesignAgent   │
│  (UI Tester)    │         │ (Fix Generator)  │
└─────────────────┘         └──────────────────┘
       │                            │
       ▼                            ▼
  Screenshots                  Code Patches
  DOM Snapshots               Test Instructions
  Test Reports                PR Descriptions
```

## Agents

### 1. LearnerAgent - React UI Tester

**Purpose**: Execute user journeys against React frontend, capture evidence, report failures

**Capabilities**:
- Browser automation (Playwright)
- Full-page & element screenshots
- DOM snapshot capture
- Console & network logging
- Multi-viewport responsive testing
- Automatic retry for flaky tests

**Input**: Test plan JSON with steps, selectors, assertions

**Output**: Structured test report with failures, screenshots, evidence

📖 [Full Documentation](./learner-agent/README.md)

### 2. WebDesignAgent - React Frontend Engineer

**Purpose**: Diagnose failures, generate minimal code fixes, provide test instructions

**Capabilities**:
- Pattern-based failure analysis
- Code patch generation (unified diffs)
- Test instruction generation (Playwright, RTL, Jest)
- PR description creation
- Rollback instructions

**Input**: Test report from LearnerAgent

**Output**: Fix plan with patches, test code, PR description

📖 [Full Documentation](./webdesign-agent/README.md)

## Quick Start

### Installation

```bash
# Install both agents
cd agents/learner-agent && npm install && npm run install-browsers
cd ../webdesign-agent && npm install
```

### 1. Run Tests (LearnerAgent)

```bash
cd learner-agent
npm run init  # Create test-plan.json
# Edit test-plan.json with your test cases
npm test
```

This creates:
- `reports/report_*.json` - Test results
- `screenshots/*` - Visual evidence
- `outbox/webdesign_*.json` - Message to WebDesignAgent

### 2. Generate Fixes (WebDesignAgent)

```bash
cd ../webdesign-agent
npm start -- analyze --report ../learner-agent/reports/report_123.json
```

This creates:
- `fix-plans/fix-*.json` - Diagnosis and patches
- `fix-plans/pr-*.md` - PR description

### 3. Auto Mode (Watch)

```bash
# Terminal 1: Run tests continuously
cd learner-agent
npm test

# Terminal 2: Auto-analyze failures
cd webdesign-agent
npm start -- watch
```

## Workflow

### Standard Flow

1. **Write test plan** - Define user journeys in JSON
2. **Run LearnerAgent** - Execute tests, capture failures
3. **Run WebDesignAgent** - Analyze report, generate fixes
4. **Apply patches** - Review and apply code changes
5. **Re-run tests** - Verify fixes with LearnerAgent
6. **Loop until green** ✅

### Example Test Plan

```json
{
  "test_cases": [
    {
      "id": "responsive-nav-001",
      "title": "Navigation menu works on mobile",
      "steps": [
        { "action": "navigate", "value": "http://localhost:3000" },
        { "action": "assertVisible", "selector": ".mobile-menu" },
        { "action": "click", "selector": ".menu-button" },
        { "action": "assertVisible", "selector": ".menu-dropdown" }
      ],
      "expected": "Mobile menu opens correctly"
    }
  ],
  "environment": {
    "base_url": "http://localhost:3000",
    "bundle_type": "CRA"
  },
  "run_options": {
    "headless": true,
    "retries": 2,
    "breakpoints": [
      { "width": 375, "height: 667 }
    ]
  }
}
```

### Example Fix Output

**Diagnosis**:
```
Category: responsive_layout
Root Cause: Navigation menu not visible at 375px viewport
Severity: high
Confidence: high
```

**Patch**:
```diff
--- a/Navigation.module.css
+++ b/Navigation.module.css
@@ -5,3 +5,10 @@
   display: flex;
 }
+
+@media (max-width: 768px) {
+  .nav {
+    flex-direction: column;
+  }
+}
```

**Test Instructions**:
- Manual: Resize to 375px, verify menu visible
- Playwright: `npm run test:e2e tests/responsive/nav.spec.ts`
- RTL: `npm test src/components/Navigation.test.tsx`

## Message Protocol

### LearnerAgent → WebDesignAgent

```json
{
  "from": "LearnerAgent",
  "report_url": "./reports/report_123.json",
  "screenshot_urls": ["./screenshots/test_001.png"],
  "failing_test_ids": ["responsive-nav-001"],
  "hypothesis": "CSS visibility issues at small viewports",
  "priority": "high",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

### WebDesignAgent → Developer

```json
{
  "fix_plan": {
    "diagnosis": {...},
    "patches": [...],
    "test_instructions": [...],
    "rollback": {...}
  },
  "pr_description": {
    "title": "fix(responsive): Navigation menu on mobile",
    "summary": "...",
    "files_changed": ["src/Navigation.module.css"],
    "how_to_test": [...]
  }
}
```

## Use Cases

### 1. Responsive Design Testing

Test layouts across multiple breakpoints (360px, 768px, 1920px) and automatically fix overflow/positioning issues.

### 2. Accessibility Audits

Verify keyboard navigation, ARIA attributes, focus management. Generate fixes for common a11y violations.

### 3. Visual Regression Detection

Capture screenshots before/after changes. Detect unexpected visual changes.

### 4. Component Integration Testing

Test user flows across multiple components. Identify state management or timing issues.

### 5. CI/CD Integration

Run LearnerAgent in CI pipeline. Auto-create issues with fix suggestions from WebDesignAgent.

## Configuration

### LearnerAgent Config

```json
{
  "run_options": {
    "headless": true,          // Headless browser
    "retries": 2,              // Retry failures 2x
    "timeout_ms": 30000,       // 30s timeout
    "breakpoints": [...],      // Custom viewports
    "redact_pii": false        // PII redaction
  }
}
```

### WebDesignAgent Config

```typescript
// src/analyzers/DiagnosisEngine.ts
const patterns = {
  responsive_layout: { ... },
  css_visibility: { ... },
  // Add custom patterns
};
```

## CI/CD Integration

### GitHub Actions Example

```yaml
name: UI Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Install dependencies
        run: npm ci

      - name: Start dev server
        run: npm run dev &

      - name: Run LearnerAgent
        working-directory: agents/learner-agent
        run: npm test

      - name: Generate fixes on failure
        if: failure()
        working-directory: agents/webdesign-agent
        run: npm start -- analyze

      - name: Upload fix plans
        if: failure()
        uses: actions/upload-artifact@v3
        with:
          name: fix-plans
          path: agents/webdesign-agent/fix-plans/
```

## Advanced Features

### Custom Diagnosis Patterns

Add new failure patterns in `DiagnosisEngine`:

```typescript
private detectCustomPattern(results: TestResult[]): FailurePattern | null {
  // Your detection logic
  return {
    category: 'custom_category',
    tests: [...],
    evidence: [...],
    confidence: 'high'
  };
}
```

### Custom Fix Templates

Add fix templates in `PatchGenerator`:

```typescript
private generateCustomPatch(diagnosis: Diagnosis): CodePatch {
  return {
    file_path: '...',
    unified_diff: '...',
    reasoning: '...'
  };
}
```

## Troubleshooting

### LearnerAgent Issues

**Tests timeout**: Increase `timeout_ms` in run_options

**Selectors not found**: Use more specific selectors or `data-testid` attributes

**Authentication fails**: Verify credentials in environment.auth

### WebDesignAgent Issues

**Generic fixes**: Request more evidence (DOM snapshots, computed styles)

**Low confidence**: Re-run LearnerAgent with additional capture options

**No patches generated**: Check that test report contains failure evidence

## Best Practices

1. **Use data-testid** - More reliable than CSS selectors
2. **Test in isolation** - Each test should be independent
3. **Start simple** - Begin with critical paths, expand coverage
4. **Review patches** - AI suggestions need human verification
5. **Version control** - Track test plans and fix history
6. **Iterate** - Re-run tests after applying fixes

## System Requirements

- Node.js 18+
- Chromium (installed via Playwright)
- 4GB RAM (for parallel testing)
- React project (CRA, Vite, or Next.js)

## Future Enhancements

- [ ] Visual diff comparison
- [ ] AI-powered selector generation
- [ ] Multi-browser testing (Firefox, Safari)
- [ ] Performance regression detection
- [ ] Automatic PR creation
- [ ] Integration with issue trackers

## Contributing

Both agents are extensible TypeScript projects. To contribute:

1. Fork the repository
2. Add features/patterns
3. Submit PR with tests
4. Update documentation

## License

MIT

## Support

For issues or questions:
- LearnerAgent: See [learner-agent/README.md](./learner-agent/README.md)
- WebDesignAgent: See [webdesign-agent/README.md](./webdesign-agent/README.md)
