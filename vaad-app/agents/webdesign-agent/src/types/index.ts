// Import LearnerAgent types (shared types)
export interface TestReport {
  summary: {
    total: number;
    passed: number;
    failed: number;
    intermittent: number;
    duration_ms: number;
    timestamp: string;
  };
  environment: {
    base_url: string;
    auth?: { username: string; password: string };
    bundle_type: 'CRA' | 'Vite' | 'Next';
    branch?: string;
    react_version?: string;
  };
  results: TestResult[];
  system_info: {
    playwright_version: string;
    browser_version: string;
    os: string;
  };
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

// WebDesignAgent specific types

export interface Diagnosis {
  category: DiagnosisCategory;
  root_cause: string;
  affected_components: string[];
  severity: 'critical' | 'high' | 'medium' | 'low';
  confidence: 'high' | 'medium' | 'low';
  evidence: string[];
  related_test_ids: string[];
}

export type DiagnosisCategory =
  | 'responsive_layout'
  | 'css_visibility'
  | 'z_index_stacking'
  | 'accessibility'
  | 'performance'
  | 'component_state'
  | 'styling_regression'
  | 'build_config'
  | 'unknown';

export interface CodePatch {
  file_path: string;
  change_type: 'modify' | 'create' | 'delete';
  unified_diff: string;
  reasoning: string;
  affected_lines?: { start: number; end: number };
  original_code?: string;
  new_code?: string;
}

export interface TestInstruction {
  type: 'manual' | 'automated_playwright' | 'automated_jest' | 'automated_rtl';
  description: string;
  code?: string;
  expected_outcome: string;
  file_path?: string;
}

export interface RollbackInfo {
  instructions: string[];
  files_to_revert: string[];
  git_commands?: string[];
  warnings?: string[];
  side_effects?: string[];
}

export interface FixPlan {
  id: string;
  timestamp: string;
  diagnosis: Diagnosis;
  patches: CodePatch[];
  test_instructions: TestInstruction[];
  rollback: RollbackInfo;
  priority: 'P0' | 'P1' | 'P2' | 'P3';
  estimated_effort: 'trivial' | 'small' | 'medium' | 'large';
  missing_evidence?: string[];
  trade_offs?: string[];
}

export interface PRDescription {
  title: string;
  summary: string;
  files_changed: string[];
  how_to_test: string[];
  screenshots_before?: string[];
  screenshots_after?: string[];
  related_issues?: string[];
  breaking_changes?: string[];
}

export interface WebDesignAgentInput {
  report: TestReport;
  screenshot_paths: string[];
  dom_snapshot_paths: string[];
  message_from_learner?: {
    hypothesis: string;
    priority: string;
    failing_test_ids: string[];
  };
}

export interface WebDesignAgentOutput {
  fix_plan: FixPlan;
  pr_description: PRDescription;
  response_to_learner?: {
    status: 'fix_ready' | 'need_more_info' | 'cannot_fix';
    message: string;
    questions?: string[];
  };
}

// Pattern detection types
export interface CSSPattern {
  property: string;
  value: string;
  selector?: string;
  line_number?: number;
}

export interface ComponentPattern {
  component_name: string;
  file_path: string;
  issue_type: string;
  snippet: string;
}

// Knowledge base types
export interface FixTemplate {
  pattern: string;
  solution: string;
  example_diff: string;
  when_to_use: string;
  caveats?: string[];
}
