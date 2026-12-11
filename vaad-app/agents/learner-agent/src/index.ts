#!/usr/bin/env node
import { program } from 'commander';
import { LearnerAgent } from './LearnerAgent.js';
import { ReportGenerator } from './reporters/ReportGenerator.js';
import { MessagingClient } from './utils/messaging.js';
import { TestPlan } from './types/index.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

program
  .name('learner-agent')
  .description('Automated React UI tester with screenshot and DOM capture capabilities')
  .version('1.0.0');

program
  .command('run')
  .description('Run tests from a test plan')
  .option('-c, --config <path>', 'Path to test plan JSON file', 'test-plan.json')
  .option('--headless', 'Run browser in headless mode', true)
  .option('--no-headless', 'Run browser in headed mode')
  .option('--no-message', 'Skip sending message to WebDesignAgent')
  .action(async (options) => {
    try {
      console.log(chalk.blue.bold('\n🤖 LearnerAgent - React UI Tester\n'));

      // Load test plan
      const configPath = path.resolve(options.config);
      if (!fs.existsSync(configPath)) {
        console.error(chalk.red(`❌ Config file not found: ${configPath}`));
        console.log(chalk.yellow(`\nCreate a test plan using the example:`));
        console.log(chalk.cyan(`  cp test-plan.example.json test-plan.json`));
        process.exit(1);
      }

      const testPlan: TestPlan = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      console.log(chalk.gray(`📋 Loaded test plan: ${configPath}`));
      console.log(chalk.gray(`   Tests: ${testPlan.test_cases.length}`));
      console.log(chalk.gray(`   Target: ${testPlan.environment.base_url}\n`));

      // Initialize and run tests
      const startTime = Date.now();
      const agent = new LearnerAgent(testPlan);

      await agent.initialize(options.headless);
      console.log(chalk.gray(`🌐 Browser initialized (headless: ${options.headless})\n`));

      const results = await agent.runTests();
      await agent.close();

      // Generate reports
      const reportGen = new ReportGenerator(results, testPlan.environment, startTime);
      const report = reportGen.generateReport();

      reportGen.printSummary(report);

      const reportPath = reportGen.saveReport(report);

      // Send message to WebDesignAgent if there are failures
      if (!options.message && (report.summary.failed > 0 || report.summary.intermittent > 0)) {
        const messagingClient = new MessagingClient();
        const message = reportGen.generateWebDesignAgentMessage(report, path.resolve(reportPath));
        await messagingClient.sendToWebDesignAgent(message);
        reportGen.saveWebDesignAgentMessage(message);
      }

      // Exit with appropriate code
      const exitCode = report.summary.failed > 0 ? 1 : 0;
      process.exit(exitCode);
    } catch (error) {
      console.error(chalk.red('\n❌ Fatal error:'), error);
      process.exit(1);
    }
  });

program
  .command('init')
  .description('Create a sample test plan configuration')
  .option('-o, --output <path>', 'Output file path', 'test-plan.json')
  .action((options) => {
    const outputPath = path.resolve(options.output);

    if (fs.existsSync(outputPath)) {
      console.error(chalk.red(`❌ File already exists: ${outputPath}`));
      process.exit(1);
    }

    const examplePath = path.join(__dirname, '../test-plan.example.json');
    if (fs.existsSync(examplePath)) {
      fs.copyFileSync(examplePath, outputPath);
    } else {
      // Fallback: create minimal config
      const minimal = {
        test_cases: [],
        environment: {
          base_url: 'http://localhost:3000',
          bundle_type: 'CRA',
        },
        run_options: {
          headless: true,
          retries: 2,
          timeout_ms: 30000,
        },
      };
      fs.writeFileSync(outputPath, JSON.stringify(minimal, null, 2));
    }

    console.log(chalk.green(`✅ Created test plan: ${outputPath}`));
    console.log(chalk.gray('\nEdit the file to add your test cases.'));
  });

program
  .command('outbox')
  .description('View pending messages in the outbox')
  .action(() => {
    const messages = MessagingClient.readOutbox();

    if (messages.length === 0) {
      console.log(chalk.gray('📭 Outbox is empty'));
      return;
    }

    console.log(chalk.blue.bold(`\n📬 Outbox (${messages.length} message(s)):\n`));

    messages.forEach((msg, idx) => {
      console.log(chalk.cyan(`${idx + 1}. ${msg.failing_test_ids.length} failing test(s)`));
      console.log(chalk.gray(`   Priority: ${msg.priority}`));
      console.log(chalk.gray(`   Hypothesis: ${msg.hypothesis}`));
      console.log(chalk.gray(`   Time: ${msg.timestamp}\n`));
    });
  });

program
  .command('install')
  .description('Install Playwright browsers')
  .action(async () => {
    const { execSync } = await import('child_process');
    console.log(chalk.blue('📦 Installing Playwright browsers...\n'));
    execSync('npx playwright install chromium', { stdio: 'inherit' });
    console.log(chalk.green('\n✅ Installation complete'));
  });

program.parse();
