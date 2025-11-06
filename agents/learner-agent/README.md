# LearnerAgent - React UI Tester & Screenshotter

Automated React UI testing agent that executes user journeys, captures reproducible evidence (DOM snapshots, screenshots, console/network logs), and reports failures to the WebDesignAgent.

## Features

- ✅ **Browser Automation**: Powered by Playwright with support for mobile viewports
- 📸 **Smart Capture**: Full-page & element screenshots, DOM snapshots, computed styles
- 📊 **Detailed Reporting**: Structured JSON reports with human-readable summaries
- 🔄 **Retry Logic**: Automatic retry for flaky tests (up to 2 additional attempts)
- 📱 **Responsive Testing**: Multi-viewport testing across breakpoints
- 🔍 **Network Monitoring**: Capture console logs and network errors
- 📤 **Agent Messaging**: Automatic notification to WebDesignAgent on failures

## Installation

```bash
cd agents/learner-agent
npm install
npm run install-browsers  # Install Playwright browsers
```

## Quick Start

1. **Create a test plan**:
```bash
npm run init  # Creates test-plan.json from example
```

2. **Edit test-plan.json** to define your test cases

3. **Run tests**:
```bash
npm test
# or with custom config
npm start -- run --config my-tests.json
```

## Test Plan Structure

```json
{
  "test_cases": [
    {
      "id": "login-001",
      "title": "User can log in",
      "steps": [
        { "action": "navigate", "value": "http://localhost:3000/login" },
        { "action": "type", "selector": "input[name='username']", "value": "user" },
        { "action": "click", "selector": "button[type='submit']" },
        { "action": "assertVisible", "selector": ".dashboard" }
      ],
      "expected": "User successfully logs in",
      "tags": ["auth", "critical"]
    }
  ],
  "environment": {
    "base_url": "http://localhost:3000",
    "bundle_type": "CRA",
    "auth": {
      "username": "testuser",
      "password": "testpass"
    }
  },
  "run_options": {
    "headless": true,
    "retries": 2,
    "timeout_ms": 30000,
    "breakpoints": [
      { "width": 375, "height": 667 },
      { "width": 1920, "height": 1080 }
    ]
  }
}
```

## Available Actions

| Action | Description | Required Fields |
|--------|-------------|----------------|
| `navigate` | Navigate to URL | `value` |
| `click` | Click element | `selector` |
| `type` | Type into input | `selector`, `value` |
| `select` | Select dropdown option | `selector`, `value` |
| `wait` | Wait for duration | `timeout` |
| `screenshot` | Capture screenshot | - |
| `assertVisible` | Assert element visible | `selector` |
| `assertText` | Assert text content | `selector`, `expected` |
| `assertStyle` | Assert computed styles | `selector`, `expected` (object) |

## CLI Commands

```bash
# Run tests
npm start -- run --config test-plan.json

# Run in headed mode (visible browser)
npm start -- run --no-headless

# Skip WebDesignAgent messaging
npm start -- run --no-message

# Initialize new test plan
npm start -- init --output my-tests.json

# View pending messages in outbox
npm start -- outbox

# Install Playwright browsers
npm start -- install
```

## Output Structure

```
agents/learner-agent/
├── screenshots/          # Full-page and element screenshots
├── dom-snapshots/        # HTML snapshots of failing elements
├── reports/              # JSON test reports
├── outbox/               # Messages to WebDesignAgent
│   └── archive/         # Processed messages
```

## Report Schema

```typescript
{
  summary: {
    total: number,
    passed: number,
    failed: number,
    intermittent: number,
    duration_ms: number,
    timestamp: string
  },
  results: [{
    test_id: string,
    status: "pass" | "fail" | "intermittent",
    failures?: [{
      error_message: string,
      screenshot_url: string,
      dom_snapshot: string,
      console_logs: string[],
      network_errors: [...],
      computed_styles: {...},
      bounding_box: {...}
    }]
  }]
}
```

## WebDesignAgent Message Format

When tests fail, LearnerAgent sends a structured message:

```json
{
  "from": "LearnerAgent",
  "report_url": "./reports/report_123.json",
  "screenshot_urls": ["./screenshots/..."],
  "failing_test_ids": ["login-001", "nav-002"],
  "hypothesis": "CSS visibility issues detected",
  "priority": "high",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

## Integration with WebDesignAgent

The LearnerAgent automatically sends failure reports to the WebDesignAgent via the outbox system. Messages include:

- Full test report URL
- Screenshot URLs for visual evidence
- Failing test IDs
- Automated hypothesis based on error patterns
- Priority level (high/medium/low)

The WebDesignAgent can poll the `outbox/` directory or implement a webhook receiver.

## System Requirements

- Node.js 18+
- TypeScript 5+
- Playwright (Chromium)
- 4GB RAM recommended for parallel testing

## Environment Variables

```bash
# Optional: Custom storage locations
LEARNER_SCREENSHOTS_DIR=./screenshots
LEARNER_REPORTS_DIR=./reports
LEARNER_OUTBOX_DIR=./outbox

# Optional: WebDesignAgent endpoint
WEBDESIGN_AGENT_URL=http://localhost:4000/api/failures
```

## Behavior Rules

1. **Always attach screenshots** for failing tests
2. **Responsive checks** run at all specified breakpoints
3. **Capture computed styles** on assertion failures
4. **Request credentials** if auth required but not provided
5. **Retry intermittent failures** up to 2 times before marking as intermittent
6. **Never modify application code** - read-only operations only

## Best Practices

- Use unique, stable selectors (data-testid preferred)
- Keep test cases atomic and independent
- Set appropriate timeouts for slow operations
- Tag tests by priority (critical, high, medium, low)
- Review intermittent tests for flakiness patterns

## Troubleshooting

**Browser not found**: Run `npm run install-browsers`

**Timeout errors**: Increase `timeout_ms` in run_options

**Selector not found**: Check element exists and selector is correct

**Authentication fails**: Verify credentials in environment.auth

## License

MIT
