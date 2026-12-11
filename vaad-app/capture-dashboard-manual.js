const { chromium } = require('playwright');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (query) => new Promise((resolve) => rl.question(query, resolve));

(async () => {
  const browser = await chromium.launch({
    headless: false
  });

  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 }
  });

  const page = await context.newPage();

  console.log('🚀 Dashboard Screenshot Capture Tool\n');
  console.log('📋 Instructions:');
  console.log('   1. Browser window will open');
  console.log('   2. Please login manually with your credentials');
  console.log('   3. Navigate to the dashboard page (/app/dashboard)');
  console.log('   4. Press Enter when you\'re ready to capture\n');

  try {
    // Navigate to localhost
    console.log('📍 Opening http://localhost:3000/app/dashboard...\n');
    await page.goto('http://localhost:3000/app/dashboard', { waitUntil: 'networkidle', timeout: 10000 }).catch(() => {
      console.log('⚠️  Could not navigate directly. Opening homepage instead...');
      return page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 10000 });
    });

    await page.waitForTimeout(2000);

    // Wait for user to login and navigate
    await question('\n✋ Press ENTER when you are logged in and on the dashboard page...');

    console.log('\n⏳ Preparing to capture screenshot...');
    await page.waitForTimeout(1000);

    // Set optimal viewport
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(500);

    console.log('📸 Capturing screenshot...\n');

    // Get current URL
    const currentUrl = page.url();
    console.log(`📍 Current URL: ${currentUrl}`);

    // Try to find dashboard container
    let captured = false;
    const selectors = [
      '[class*="Dashboard_container"]',
      '[class*="dashboard"]',
      '[class*="Dashboard"]',
      'main',
      '[role="main"]',
      '#root > div > div'
    ];

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        if (await element.isVisible({ timeout: 1000 })) {
          const box = await element.boundingBox();
          if (box && box.width > 900) {
            await element.screenshot({
              path: 'src/img/dashboardImg-new.png'
            });
            console.log(`✅ Captured using selector: ${selector}`);
            console.log(`   Size: ${Math.round(box.width)}x${Math.round(box.height)}px`);
            captured = true;
            break;
          }
        }
      } catch (e) {
        // Continue
      }
    }

    // Fallback to full page
    if (!captured) {
      console.log('📸 Capturing full viewport...');
      await page.screenshot({
        path: 'src/img/dashboardImg-new.png',
        fullPage: false
      });
      console.log('✅ Captured viewport screenshot');
    }

    console.log('\n✨ Screenshot saved successfully!');
    console.log('📁 Location: src/img/dashboardImg-new.png');
    console.log('\n💡 Review the screenshot. If good, I can replace the old image.');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }

  rl.close();
  console.log('\nClosing browser in 2 seconds...');
  await page.waitForTimeout(2000);
  await browser.close();
  process.exit(0);
})();
