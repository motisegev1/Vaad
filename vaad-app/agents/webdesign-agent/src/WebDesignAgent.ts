import { DiagnosisEngine } from './analyzers/DiagnosisEngine.js';
import { PatchGenerator } from './generators/PatchGenerator.js';
import { TestInstructionGenerator } from './generators/TestInstructionGenerator.js';
import { PRDescriptionGenerator } from './generators/PRDescriptionGenerator.js';
import {
  TestReport,
  WebDesignAgentInput,
  WebDesignAgentOutput,
  FixPlan,
  RollbackInfo,
} from './types/index.js';
import fs from 'fs-extra';
import * as path from 'path';

export class WebDesignAgent {
  private diagnosisEngine: DiagnosisEngine;
  private patchGenerator: PatchGenerator;
  private testInstructionGenerator: TestInstructionGenerator;
  private prGenerator: PRDescriptionGenerator;

  constructor(
    private report: TestReport,
    private projectRoot: string = process.cwd()
  ) {
    this.diagnosisEngine = new DiagnosisEngine(report);
    this.patchGenerator = new PatchGenerator(projectRoot);
    this.testInstructionGenerator = new TestInstructionGenerator();
    this.prGenerator = new PRDescriptionGenerator();
  }

  /**
   * Main entry point: analyze report and generate fix plan
   */
  async processReport(): Promise<WebDesignAgentOutput> {
    console.log('🔍 Analyzing test report...\n');

    // Step 1: Diagnose issues
    const diagnoses = this.diagnosisEngine.analyze();

    if (diagnoses.length === 0) {
      return {
        fix_plan: this.createEmptyFixPlan(),
        pr_description: {
          title: 'No issues found',
          summary: 'All tests passed successfully.',
          files_changed: [],
          how_to_test: [],
        },
        response_to_learner: {
          status: 'fix_ready',
          message: 'No fixes needed - all tests passed!',
        },
      };
    }

    console.log(`Found ${diagnoses.length} issue(s) to fix:\n`);
    diagnoses.forEach((d, i) => {
      console.log(`${i + 1}. [${d.severity.toUpperCase()}] ${d.category}: ${d.root_cause.split('.')[0]}`);
    });
    console.log('');

    // Step 2: Generate fix plan for highest priority diagnosis
    const primaryDiagnosis = diagnoses[0];
    const fixPlan = await this.createFixPlan(primaryDiagnosis);

    // Step 3: Generate PR description
    const prDescription = this.prGenerator.generate(fixPlan);

    // Step 4: Prepare response
    const response = this.prepareResponse(fixPlan, diagnoses);

    return {
      fix_plan: fixPlan,
      pr_description: prDescription,
      response_to_learner: response,
    };
  }

  private async createFixPlan(diagnosis: any): Promise<FixPlan> {
    console.log(`\n📝 Generating fix plan for: ${diagnosis.category}\n`);

    // Generate patches
    const patches = await this.patchGenerator.generatePatches(diagnosis);
    console.log(`Generated ${patches.length} patch(es)`);

    // Generate test instructions
    const testInstructions = this.testInstructionGenerator.generateInstructions(diagnosis);
    console.log(`Generated ${testInstructions.length} test instruction(s)`);

    // Generate rollback info
    const rollback = this.generateRollbackInfo(patches);

    // Determine priority
    const priority = this.determinePriority(diagnosis);

    // Estimate effort
    const effort = this.estimateEffort(patches);

    // Check for missing evidence
    const missingEvidence = this.identifyMissingEvidence(diagnosis);

    const fixPlan: FixPlan = {
      id: `fix-${Date.now()}`,
      timestamp: new Date().toISOString(),
      diagnosis,
      patches,
      test_instructions: testInstructions,
      rollback,
      priority,
      estimated_effort: effort,
      missing_evidence: missingEvidence.length > 0 ? missingEvidence : undefined,
      trade_offs: this.identifyTradeOffs(patches),
    };

    return fixPlan;
  }

  private generateRollbackInfo(patches: any[]): RollbackInfo {
    const filesToRevert = patches.map((p) => p.file_path).filter((f) => !f.includes('<'));

    return {
      instructions: [
        'To rollback this change:',
        '1. Revert the commit: `git revert <commit-hash>`',
        '2. Or manually restore files from previous commit',
        '3. Re-run tests to ensure rollback was successful',
      ],
      files_to_revert: filesToRevert,
      git_commands: [
        'git revert HEAD',
        '# or for specific files:',
        ...filesToRevert.map((f) => `git checkout HEAD~1 ${f}`),
      ],
      warnings: [
        'Reverting may cause original test failures to reappear',
        'Check that dependent components still function correctly',
      ],
      side_effects: this.identifySideEffects(patches),
    };
  }

  private determinePriority(diagnosis: any): 'P0' | 'P1' | 'P2' | 'P3' {
    const { severity } = diagnosis;

    if (severity === 'critical') return 'P0';
    if (severity === 'high') return 'P1';
    if (severity === 'medium') return 'P2';
    return 'P3';
  }

  private estimateEffort(patches: any[]): 'trivial' | 'small' | 'medium' | 'large' {
    const totalPatches = patches.length;
    const totalChanges = patches.reduce((sum, p) => {
      const lines = (p.new_code || '').split('\n').length;
      return sum + lines;
    }, 0);

    if (totalChanges < 10 && totalPatches <= 1) return 'trivial';
    if (totalChanges < 50 && totalPatches <= 3) return 'small';
    if (totalChanges < 200 && totalPatches <= 5) return 'medium';
    return 'large';
  }

  private identifyMissingEvidence(diagnosis: any): string[] {
    const missing: string[] = [];

    // Check if we have enough evidence
    if (!diagnosis.evidence || diagnosis.evidence.length === 0) {
      missing.push('No evidence captured - request full test report');
    }

    // Check for specific data based on category
    if (diagnosis.category === 'responsive_layout') {
      const hasComputedStyles = diagnosis.evidence.some((e: string) =>
        e.includes('Computed:')
      );
      if (!hasComputedStyles) {
        missing.push('Request computed styles for failing element at mobile viewport');
      }
    }

    if (diagnosis.category === 'css_visibility') {
      const hasBoundingBox = diagnosis.evidence.some((e: string) =>
        e.includes('bounding')
      );
      if (!hasBoundingBox) {
        missing.push('Request bounding box coordinates of hidden element');
      }
    }

    if (diagnosis.confidence === 'low') {
      missing.push('Low confidence diagnosis - request additional screenshots or DOM snapshots');
    }

    return missing;
  }

  private identifyTradeOffs(patches: any[]): string[] {
    const tradeoffs: string[] = [];

    patches.forEach((patch) => {
      if (patch.reasoning.includes('z-index')) {
        tradeoffs.push('Increasing z-index may affect other overlaying elements');
      }

      if (patch.reasoning.includes('position')) {
        tradeoffs.push('Changing position property creates new stacking context');
      }

      if (patch.reasoning.includes('media query')) {
        tradeoffs.push('Additional media queries increase CSS bundle size');
      }

      if (patch.reasoning.includes('useEffect')) {
        tradeoffs.push('Additional cleanup logic may slightly impact performance');
      }
    });

    return tradeoffs;
  }

  private identifySideEffects(patches: any[]): string[] {
    const sideEffects: string[] = [];

    patches.forEach((patch) => {
      if (patch.file_path.includes('.module.css') || patch.file_path.includes('.css')) {
        sideEffects.push('CSS changes may affect other components using the same classes');
      }

      if (patch.reasoning.includes('stacking context')) {
        sideEffects.push('Stacking context changes may affect dropdown/modal positioning');
      }
    });

    return sideEffects;
  }

  private prepareResponse(fixPlan: FixPlan, allDiagnoses: any[]): any {
    if (fixPlan.missing_evidence && fixPlan.missing_evidence.length > 0) {
      return {
        status: 'need_more_info',
        message: 'Generated best-effort fix, but need additional data for confidence',
        questions: fixPlan.missing_evidence,
      };
    }

    if (fixPlan.patches.length === 0) {
      return {
        status: 'cannot_fix',
        message: 'Unable to generate specific fix without more context',
        questions: [
          'Please provide DOM snapshots and computed styles for failing elements',
          'Include component source files for affected components',
        ],
      };
    }

    let message = `Generated fix plan with ${fixPlan.patches.length} patch(es). `;
    message += `Priority: ${fixPlan.priority}, Effort: ${fixPlan.estimated_effort}. `;

    if (allDiagnoses.length > 1) {
      message += `Note: ${allDiagnoses.length - 1} additional issue(s) detected that may need separate fixes.`;
    }

    return {
      status: 'fix_ready',
      message,
    };
  }

  private createEmptyFixPlan(): FixPlan {
    return {
      id: `fix-${Date.now()}`,
      timestamp: new Date().toISOString(),
      diagnosis: {
        category: 'unknown',
        root_cause: 'No issues detected',
        affected_components: [],
        severity: 'low',
        confidence: 'high',
        evidence: [],
        related_test_ids: [],
      },
      patches: [],
      test_instructions: [],
      rollback: {
        instructions: [],
        files_to_revert: [],
      },
      priority: 'P3',
      estimated_effort: 'trivial',
    };
  }

  /**
   * Save fix plan to disk
   */
  async saveFixPlan(fixPlan: FixPlan, outputDir: string = 'fix-plans'): Promise<string> {
    await fs.ensureDir(outputDir);
    const filename = path.join(outputDir, `${fixPlan.id}.json`);
    await fs.writeJSON(filename, fixPlan, { spaces: 2 });
    return filename;
  }

  /**
   * Save PR description to disk
   */
  async savePRDescription(pr: any, outputDir: string = 'fix-plans'): Promise<string> {
    await fs.ensureDir(outputDir);
    const filename = path.join(outputDir, `pr-${Date.now()}.md`);
    const markdown = this.prGenerator.generateMarkdown(pr);
    await fs.writeFile(filename, markdown);
    return filename;
  }
}
