import {
  TestReport,
  TestResult,
  TestFailure,
  Diagnosis,
  DiagnosisCategory,
} from '../types/index.js';

export class DiagnosisEngine {
  constructor(private report: TestReport) {}

  /**
   * Analyze test failures and produce prioritized diagnoses
   */
  analyze(): Diagnosis[] {
    const failedResults = this.report.results.filter(
      (r) => r.status === 'fail' || r.status === 'intermittent'
    );

    if (failedResults.length === 0) {
      return [];
    }

    const diagnoses: Diagnosis[] = [];

    // Group failures by pattern
    const patterns = this.detectPatterns(failedResults);

    // Analyze each pattern
    for (const pattern of patterns) {
      const diagnosis = this.createDiagnosis(pattern);
      diagnoses.push(diagnosis);
    }

    // Sort by severity and confidence
    return diagnoses.sort((a, b) => {
      const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
      const confidenceOrder = { high: 0, medium: 1, low: 2 };

      const severityDiff = severityOrder[a.severity] - severityOrder[b.severity];
      if (severityDiff !== 0) return severityDiff;

      return confidenceOrder[a.confidence] - confidenceOrder[b.confidence];
    });
  }

  private detectPatterns(results: TestResult[]): FailurePattern[] {
    const patterns: FailurePattern[] = [];

    // Pattern 1: Viewport-specific failures (responsive issues)
    const viewportFailures = this.detectViewportIssues(results);
    if (viewportFailures) patterns.push(viewportFailures);

    // Pattern 2: Visibility issues
    const visibilityFailures = this.detectVisibilityIssues(results);
    if (visibilityFailures) patterns.push(visibilityFailures);

    // Pattern 3: Z-index / stacking issues
    const stackingFailures = this.detectStackingIssues(results);
    if (stackingFailures) patterns.push(stackingFailures);

    // Pattern 4: Accessibility issues
    const a11yFailures = this.detectA11yIssues(results);
    if (a11yFailures) patterns.push(a11yFailures);

    // Pattern 5: Component state issues
    const stateFailures = this.detectStateIssues(results);
    if (stateFailures) patterns.push(stateFailures);

    return patterns;
  }

  private detectViewportIssues(results: TestResult[]): FailurePattern | null {
    const smallViewportFailures = results.filter(
      (r) => r.viewport && r.viewport.width < 768 && r.failures && r.failures.length > 0
    );

    if (smallViewportFailures.length === 0) return null;

    const evidence: string[] = [];
    const testIds: string[] = [];
    const affectedComponents = new Set<string>();

    smallViewportFailures.forEach((result) => {
      testIds.push(result.test_id);
      result.failures?.forEach((failure) => {
        evidence.push(
          `Test ${result.test_id} failed at ${result.viewport?.width}x${result.viewport?.height}: ${failure.error_message}`
        );

        // Extract component from error or selector
        if (failure.computed_styles) {
          const display = failure.computed_styles.display;
          const visibility = failure.computed_styles.visibility;
          const overflow = failure.computed_styles.overflow;

          evidence.push(`  Computed: display=${display}, visibility=${visibility}, overflow=${overflow}`);
        }
      });
    });

    return {
      category: 'responsive_layout',
      tests: smallViewportFailures,
      evidence,
      testIds,
      affectedComponents: Array.from(affectedComponents),
      confidence: 'high',
    };
  }

  private detectVisibilityIssues(results: TestResult[]): FailurePattern | null {
    const visibilityFailures = results.filter((r) =>
      r.failures?.some(
        (f) =>
          f.error_message.toLowerCase().includes('visible') ||
          f.error_message.toLowerCase().includes('hidden') ||
          f.computed_styles?.visibility === 'hidden' ||
          f.computed_styles?.display === 'none'
      )
    );

    if (visibilityFailures.length === 0) return null;

    const evidence: string[] = [];
    const testIds = visibilityFailures.map((r) => r.test_id);

    visibilityFailures.forEach((result) => {
      result.failures?.forEach((failure) => {
        evidence.push(`${result.test_id}: ${failure.error_message}`);
        if (failure.computed_styles) {
          evidence.push(`  display: ${failure.computed_styles.display}`);
          evidence.push(`  visibility: ${failure.computed_styles.visibility}`);
          evidence.push(`  opacity: ${failure.computed_styles.opacity}`);
        }
      });
    });

    return {
      category: 'css_visibility',
      tests: visibilityFailures,
      evidence,
      testIds,
      affectedComponents: [],
      confidence: 'high',
    };
  }

  private detectStackingIssues(results: TestResult[]): FailurePattern | null {
    const stackingFailures = results.filter((r) =>
      r.failures?.some(
        (f) =>
          f.error_message.toLowerCase().includes('overlap') ||
          f.error_message.toLowerCase().includes('covered') ||
          f.computed_styles?.['z-index']
      )
    );

    if (stackingFailures.length === 0) return null;

    const evidence: string[] = [];
    const testIds = stackingFailures.map((r) => r.test_id);

    stackingFailures.forEach((result) => {
      result.failures?.forEach((failure) => {
        evidence.push(`${result.test_id}: ${failure.error_message}`);
        if (failure.computed_styles) {
          evidence.push(`  z-index: ${failure.computed_styles['z-index']}`);
          evidence.push(`  position: ${failure.computed_styles.position}`);
        }
      });
    });

    return {
      category: 'z_index_stacking',
      tests: stackingFailures,
      evidence,
      testIds,
      affectedComponents: [],
      confidence: 'medium',
    };
  }

  private detectA11yIssues(results: TestResult[]): FailurePattern | null {
    const a11yFailures = results.filter((r) =>
      r.failures?.some(
        (f) =>
          f.error_message.toLowerCase().includes('keyboard') ||
          f.error_message.toLowerCase().includes('focus') ||
          f.error_message.toLowerCase().includes('aria') ||
          f.error_message.toLowerCase().includes('accessibility')
      )
    );

    if (a11yFailures.length === 0) return null;

    const evidence: string[] = [];
    const testIds = a11yFailures.map((r) => r.test_id);

    a11yFailures.forEach((result) => {
      result.failures?.forEach((failure) => {
        evidence.push(`${result.test_id}: ${failure.error_message}`);
      });
    });

    return {
      category: 'accessibility',
      tests: a11yFailures,
      evidence,
      testIds,
      affectedComponents: [],
      confidence: 'medium',
    };
  }

  private detectStateIssues(results: TestResult[]): FailurePattern | null {
    const stateFailures = results.filter((r) =>
      r.failures?.some(
        (f) =>
          f.error_message.toLowerCase().includes('state') ||
          f.error_message.toLowerCase().includes('render') ||
          (r.status === 'intermittent' && r.attempts > 1)
      )
    );

    if (stateFailures.length === 0) return null;

    const evidence: string[] = [];
    const testIds = stateFailures.map((r) => r.test_id);

    stateFailures.forEach((result) => {
      if (result.status === 'intermittent') {
        evidence.push(`${result.test_id}: Intermittent failure (${result.attempts} attempts)`);
      }
      result.failures?.forEach((failure) => {
        evidence.push(`${result.test_id}: ${failure.error_message}`);
      });
    });

    return {
      category: 'component_state',
      tests: stateFailures,
      evidence,
      testIds,
      affectedComponents: [],
      confidence: 'low',
    };
  }

  private createDiagnosis(pattern: FailurePattern): Diagnosis {
    const rootCause = this.determineRootCause(pattern);
    const severity = this.determineSeverity(pattern);

    return {
      category: pattern.category,
      root_cause: rootCause,
      affected_components: pattern.affectedComponents,
      severity,
      confidence: pattern.confidence,
      evidence: pattern.evidence,
      related_test_ids: pattern.testIds,
    };
  }

  private determineRootCause(pattern: FailurePattern): string {
    const rootCauseMap: Record<DiagnosisCategory, string> = {
      responsive_layout:
        'Elements not properly sized or positioned at small viewport widths. Likely missing responsive CSS rules or incorrect breakpoint logic.',
      css_visibility:
        'Elements hidden by CSS (display: none, visibility: hidden, or opacity: 0). Check conditional classes or state-based styling.',
      z_index_stacking:
        'Elements covered by overlapping components due to z-index or stacking context issues. Modal/dropdown may be behind other elements.',
      accessibility:
        'Accessibility violations detected. Elements may not be keyboard-accessible or lack proper ARIA attributes.',
      performance:
        'Slow rendering or timeouts detected. Component may be re-rendering excessively or blocking the main thread.',
      component_state:
        'Intermittent failures suggest race condition or state update timing issue. Component may update asynchronously without proper loading states.',
      styling_regression:
        'CSS styling not applied correctly. May be due to specificity issues, incorrect class names, or missing imports.',
      build_config:
        'Build configuration issue affecting frontend bundle. Check Vite/CRA config, polyfills, or environment variables.',
      unknown:
        'Unable to determine root cause from available evidence. Additional data capture may be needed.',
    };

    return rootCauseMap[pattern.category];
  }

  private determineSeverity(pattern: FailurePattern): 'critical' | 'high' | 'medium' | 'low' {
    const failureCount = pattern.tests.length;
    const totalTests = this.report.summary.total;
    const failureRate = failureCount / totalTests;

    // Critical: Affects > 50% of tests or is auth/payment related
    if (failureRate > 0.5) return 'critical';
    if (pattern.testIds.some((id) => id.includes('auth') || id.includes('payment'))) {
      return 'critical';
    }

    // High: Affects > 25% of tests or is responsive issue on mobile
    if (failureRate > 0.25) return 'high';
    if (pattern.category === 'responsive_layout') return 'high';

    // Medium: Affects multiple tests or is accessibility issue
    if (failureCount > 2) return 'medium';
    if (pattern.category === 'accessibility') return 'medium';

    return 'low';
  }
}

interface FailurePattern {
  category: DiagnosisCategory;
  tests: TestResult[];
  evidence: string[];
  testIds: string[];
  affectedComponents: string[];
  confidence: 'high' | 'medium' | 'low';
}
