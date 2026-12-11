#!/usr/bin/env node
import { program } from 'commander';
import { WebDesignAgent } from './WebDesignAgent.js';
import { TestReport } from './types/index.js';
import fs from 'fs-extra';
import * as path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

program
  .name('webdesign-agent')
  .description('Senior React Frontend Engineer agent for diagnosing and fixing UI issues')
  .version('1.0.0');

program
  .command('analyze')
  .description('Analyze a test report from LearnerAgent and generate fix plan')
  .option('-r, --report <path>', 'Path to test report JSON file from LearnerAgent', 'reports/report.json')
  .option('-o, --output <dir>', 'Output directory for fix plans', 'fix-plans')
  .option('--project-root <path>', 'Root directory of the React project', process.cwd())
  .action(async (options) => {
    try {
      console.log(chalk.blue.bold('\n🎨 WebDesignAgent - React UI Fix Generator\n'));

      // Load test report
      const reportPath = path.resolve(options.report);
      if (!(await fs.pathExists(reportPath))) {
        console.error(chalk.red(`❌ Report file not found: ${reportPath}`));
        console.log(chalk.yellow('\nExpected LearnerAgent test report JSON file.'));
        process.exit(1);
      }

      console.log(chalk.gray(`📊 Loading report: ${reportPath}`));
      const report: TestReport = await fs.readJSON(reportPath);

      console.log(chalk.gray(`   Total tests: ${report.summary.total}`));
      console.log(chalk.gray(`   Failed: ${report.summary.failed}`));
      console.log(chalk.gray(`   Intermittent: ${report.summary.intermittent}\n`));

      // Check if there are failures to analyze
      if (report.summary.failed === 0 && report.summary.intermittent === 0) {
        console.log(chalk.green('✅ All tests passed! No fixes needed.\n'));
        process.exit(0);
      }

      // Initialize agent
      const agent = new WebDesignAgent(report, options.projectRoot);

      // Process report and generate fix plan
      const output = await agent.processReport();

      // Save fix plan
      const fixPlanPath = await agent.saveFixPlan(output.fix_plan, options.output);
      console.log(chalk.green(`\n✅ Fix plan saved: ${fixPlanPath}`));

      // Save PR description
      const prPath = await agent.savePRDescription(output.pr_description, options.output);
      console.log(chalk.green(`✅ PR description saved: ${prPath}\n`));

      // Print summary
      printSummary(output);

      // Print response to LearnerAgent
      if (output.response_to_learner) {
        console.log(chalk.cyan('\n📨 Response to LearnerAgent:'));
        console.log(chalk.gray(`   Status: ${output.response_to_learner.status}`));
        console.log(chalk.gray(`   Message: ${output.response_to_learner.message}`));

        if (output.response_to_learner.questions) {
          console.log(chalk.yellow('\n   ⚠️  Additional data needed:'));
          output.response_to_learner.questions.forEach((q) => {
            console.log(chalk.yellow(`      • ${q}`));
          });
        }
      }

      console.log(chalk.blue('\n' + '='.repeat(60) + '\n'));

      process.exit(0);
    } catch (error) {
      console.error(chalk.red('\n❌ Error:'), error);
      process.exit(1);
    }
  });

program
  .command('watch')
  .description('Watch LearnerAgent outbox for new reports and auto-analyze')
  .option('-i, --inbox <dir>', 'Directory to watch for incoming reports', '../learner-agent/outbox')
  .option('-o, --output <dir>', 'Output directory for fix plans', 'fix-plans')
  .option('--interval <seconds>', 'Polling interval in seconds', '10')
  .action(async (options) => {
    console.log(chalk.blue.bold('\n🎨 WebDesignAgent - Watch Mode\n'));
    console.log(chalk.gray(`👀 Watching: ${options.inbox}`));
    console.log(chalk.gray(`📤 Output: ${options.output}`));
    console.log(chalk.gray(`⏱️  Interval: ${options.interval}s\n`));

    const inboxPath = path.resolve(options.inbox);
    await fs.ensureDir(inboxPath);

    const processedSet = new Set<string>();

    const checkInbox = async () => {
      try {
        const files = await fs.readdir(inboxPath);
        const jsonFiles = files.filter((f) => f.endsWith('.json') && !processedSet.has(f));

        if (jsonFiles.length > 0) {
          console.log(chalk.cyan(`\n📬 Found ${jsonFiles.length} new message(s)\n`));

          for (const file of jsonFiles) {
            const filePath = path.join(inboxPath, file);
            console.log(chalk.gray(`Processing: ${file}`));

            try {
              const message = await fs.readJSON(filePath);

              // Extract report path from message
              if (message.report_url) {
                const reportPath = path.resolve(message.report_url);
                if (await fs.pathExists(reportPath)) {
                  // Run analysis
                  const report: TestReport = await fs.readJSON(reportPath);
                  const agent = new WebDesignAgent(report);
                  const output = await agent.processReport();

                  await agent.saveFixPlan(output.fix_plan, options.output);
                  await agent.savePRDescription(output.pr_description, options.output);

                  console.log(chalk.green(`✅ Fix plan generated for ${file}\n`));
                } else {
                  console.log(chalk.yellow(`⚠️  Report not found: ${reportPath}`));
                }
              }

              processedSet.add(file);
            } catch (err) {
              console.error(chalk.red(`❌ Error processing ${file}:`), err);
            }
          }
        }
      } catch (error) {
        console.error(chalk.red('Error checking inbox:'), error);
      }
    };

    // Initial check
    await checkInbox();

    // Poll for new files
    const intervalMs = parseInt(options.interval) * 1000;
    setInterval(checkInbox, intervalMs);

    console.log(chalk.green('✅ Watch mode active. Press Ctrl+C to stop.\n'));
  });

program
  .command('inbox')
  .description('List pending messages in LearnerAgent outbox')
  .option('-i, --inbox <dir>', 'Directory containing incoming reports', '../learner-agent/outbox')
  .action(async (options) => {
    const inboxPath = path.resolve(options.inbox);

    if (!(await fs.pathExists(inboxPath))) {
      console.log(chalk.gray('📭 Inbox directory not found'));
      return;
    }

    const files = await fs.readdir(inboxPath);
    const jsonFiles = files.filter((f) => f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      console.log(chalk.gray('📭 No pending messages'));
      return;
    }

    console.log(chalk.blue.bold(`\n📬 Inbox (${jsonFiles.length} message(s)):\n`));

    for (const file of jsonFiles) {
      const filePath = path.join(inboxPath, file);
      const message = await fs.readJSON(filePath);

      console.log(chalk.cyan(`📄 ${file}`));
      if (message.from) console.log(chalk.gray(`   From: ${message.from}`));
      if (message.failing_test_ids) {
        console.log(chalk.gray(`   Failing tests: ${message.failing_test_ids.length}`));
      }
      if (message.priority) console.log(chalk.gray(`   Priority: ${message.priority}`));
      if (message.hypothesis) console.log(chalk.gray(`   Hypothesis: ${message.hypothesis}`));
      console.log('');
    }
  });

function printSummary(output: any) {
  console.log(chalk.blue.bold('📋 Fix Plan Summary\n'));

  const { fix_plan, pr_description } = output;
  const { diagnosis } = fix_plan;

  console.log(chalk.white(`Category: ${chalk.bold(diagnosis.category)}`));
  console.log(chalk.white(`Severity: ${getSeverityColor(diagnosis.severity)(diagnosis.severity)}`));
  console.log(chalk.white(`Confidence: ${diagnosis.confidence}`));
  console.log(chalk.white(`Priority: ${fix_plan.priority}`));
  console.log(chalk.white(`Effort: ${fix_plan.estimated_effort}\n`));

  console.log(chalk.white('Root Cause:'));
  console.log(chalk.gray(`  ${diagnosis.root_cause.split('.')[0]}.\n`));

  console.log(chalk.white(`Patches: ${fix_plan.patches.length}`));
  fix_plan.patches.forEach((patch: any, i: number) => {
    console.log(chalk.gray(`  ${i + 1}. ${patch.file_path}`));
  });

  console.log(chalk.white(`\nTest Instructions: ${fix_plan.test_instructions.length}`));
  fix_plan.test_instructions.forEach((inst: any, i: number) => {
    console.log(chalk.gray(`  ${i + 1}. ${inst.type}`));
  });

  if (fix_plan.trade_offs && fix_plan.trade_offs.length > 0) {
    console.log(chalk.yellow('\n⚠️  Trade-offs:'));
    fix_plan.trade_offs.forEach((t: string) => {
      console.log(chalk.yellow(`  • ${t}`));
    });
  }

  console.log(chalk.white('\n📝 PR Title:'));
  console.log(chalk.cyan(`  ${pr_description.title}`));
}

function getSeverityColor(severity: string) {
  switch (severity) {
    case 'critical':
      return chalk.red.bold;
    case 'high':
      return chalk.red;
    case 'medium':
      return chalk.yellow;
    case 'low':
      return chalk.green;
    default:
      return chalk.white;
  }
}

program.parse();
