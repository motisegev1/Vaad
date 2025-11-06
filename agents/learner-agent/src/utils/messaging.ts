import { WebDesignAgentMessage } from '../types/index.js';
import * as fs from 'fs';
import * as path from 'path';

export class MessagingClient {
  private messageQueue: WebDesignAgentMessage[] = [];

  /**
   * Send a message to the WebDesignAgent
   * In production, this could use:
   * - HTTP API endpoint
   * - Message queue (RabbitMQ, SQS, etc.)
   * - WebSocket
   * - File-based queue
   */
  async sendToWebDesignAgent(message: WebDesignAgentMessage): Promise<void> {
    console.log('\n📤 Sending message to WebDesignAgent...');
    console.log(`   Report: ${message.report_url}`);
    console.log(`   Failing tests: ${message.failing_test_ids.length}`);
    console.log(`   Priority: ${message.priority}`);
    console.log(`   Hypothesis: ${message.hypothesis}`);

    // Save to outbox for pickup
    this.saveToOutbox(message);

    // TODO: Implement actual delivery mechanism
    // Example: await axios.post('http://webdesign-agent/api/failures', message);

    this.messageQueue.push(message);
  }

  private saveToOutbox(message: WebDesignAgentMessage): void {
    const outboxDir = 'outbox';
    if (!fs.existsSync(outboxDir)) {
      fs.mkdirSync(outboxDir, { recursive: true });
    }

    const filename = path.join(outboxDir, `webdesign_${Date.now()}.json`);
    fs.writeFileSync(filename, JSON.stringify(message, null, 2));
    console.log(`   ✅ Message queued: ${filename}`);
  }

  /**
   * Get pending messages (for testing/debugging)
   */
  getPendingMessages(): WebDesignAgentMessage[] {
    return [...this.messageQueue];
  }

  /**
   * Clear message queue
   */
  clearQueue(): void {
    this.messageQueue = [];
  }

  /**
   * Read messages from outbox directory
   */
  static readOutbox(): WebDesignAgentMessage[] {
    const outboxDir = 'outbox';
    if (!fs.existsSync(outboxDir)) {
      return [];
    }

    const files = fs.readdirSync(outboxDir).filter((f) => f.endsWith('.json'));
    return files.map((file) => {
      const content = fs.readFileSync(path.join(outboxDir, file), 'utf-8');
      return JSON.parse(content) as WebDesignAgentMessage;
    });
  }

  /**
   * Archive processed message
   */
  static archiveMessage(filename: string): void {
    const archiveDir = 'outbox/archive';
    if (!fs.existsSync(archiveDir)) {
      fs.mkdirSync(archiveDir, { recursive: true });
    }

    const sourcePath = path.join('outbox', filename);
    const destPath = path.join(archiveDir, filename);

    if (fs.existsSync(sourcePath)) {
      fs.renameSync(sourcePath, destPath);
    }
  }
}
