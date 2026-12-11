export interface TestStep {
  action: 'navigate' | 'click' | 'type' | 'select' | 'wait' | 'screenshot' | 'assertVisible' | 'assertText' | 'assertStyle';
  selector?: string;
  value?: string;
  expected?: string | Record<string, string>;
  timeout?: number;
}

export interface TestCase {
  id: string;
  title: string;
  steps: TestStep[];
  expected: string;
  viewport?: { width: number; height: number };
  tags?: string[];
}

export interface TestPlan {
  test_cases: TestCase[];
  environment: Environment;
  run_options?: RunOptions;
}

export interface Environment {
  base_url: string;
  auth?: {
    username: string;
    password: string;
  };
  bundle_type: 'CRA' | 'Vite' | 'Next';
  branch?: string;
  react_version?: string;
}

export interface RunOptions {
  headless?: boolean;
  retries?: number;
  timeout_ms?: number;
  breakpoints?: Array<{ width: number; height: number }>;
  redact_pii?: boolean;
}

export interface TestFailure {
  test_id: string;
  step_index: number;
  error_message: string;
  screenshot_url?: string;
  element_screenshot_url?: string;
  dom_snapshot?: string;
  console_logs: string[];
  network_errors: NetworkError[];
  computed_styles?: Record<string, string>;
  bounding_box?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  attempt: number;
  timestamp: string;
}

export interface NetworkError {
  url: string;
  status: number;
  method: string;
  timestamp: string;
  error?: string;
}

export interface TestResult {
  test_id: string;
  title: string;
  status: 'pass' | 'fail' | 'intermittent';
  duration_ms: number;
  attempts: number;
  failures?: TestFailure[];
  viewport?: { width: number; height: number };
}

export interface TestReport {
  summary: {
    total: number;
    passed: number;
    failed: number;
    intermittent: number;
    duration_ms: number;
    timestamp: string;
  };
  environment: Environment;
  results: TestResult[];
  system_info: {
    playwright_version: string;
    browser_version: string;
    os: string;
  };
}

export interface WebDesignAgentMessage {
  from: 'LearnerAgent';
  report_url: string;
  screenshot_urls: string[];
  failing_test_ids: string[];
  hypothesis: string;
  priority: 'high' | 'medium' | 'low';
  timestamp: string;
}
