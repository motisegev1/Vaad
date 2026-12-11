const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 300
  });

  const context = await browser.newContext({
    viewport: { width: 2400, height: 1400 },  // Much larger viewport
    deviceScaleFactor: 2  // Higher resolution (2x)
  });

  const page = await context.newPage();

  console.log('🚀 Capturing LARGE High-Resolution Dashboard Screenshot\n');
  console.log('📐 Viewport: 2400x1400px @ 2x resolution');
  console.log('📝 You have 30 seconds to:');
  console.log('   1. Login with your credentials');
  console.log('   2. Navigate to the dashboard\n');

  try {
    // Navigate to the app
    console.log('📍 Opening http://localhost:3000/app/dashboard...');
    await page.goto('http://localhost:3000/app/dashboard', { timeout: 10000 }).catch(async () => {
      console.log('⚠️  Redirected, opening homepage...');
      await page.goto('http://localhost:3000', { timeout: 10000 });
    });

    // Wait 30 seconds for user to login and navigate
    console.log('\n⏰ Waiting 30 seconds...');
    for (let i = 30; i > 0; i--) {
      process.stdout.write(`\r   ${i} seconds remaining...`);
      await page.waitForTimeout(1000);
    }
    console.log('\n');

    const currentUrl = page.url();
    console.log(`📍 Current URL: ${currentUrl}`);

    // Set larger viewport
    console.log('📐 Setting viewport to 2400x1400...');
    await page.setViewportSize({ width: 2400, height: 1400 });
    await page.waitForTimeout(1500);

    console.log('📸 Capturing high-resolution screenshot...');

    // Capture the entire page with high quality
    await page.screenshot({
      path: 'src/img/dashboardImg-new.png',
      fullPage: true,
      type: 'png'
    });

    // Get page dimensions
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    }));

    console.log('✅ Large screenshot captured!');
    console.log(`   Page size: ${dimensions.width}x${dimensions.height}px`);
    console.log(`   Viewport: ${dimensions.viewportWidth}x${dimensions.viewportHeight}px`);
    console.log(`   Scale factor: 2x (High Resolution)`);
    console.log('\n✨ Screenshot saved to: src/img/dashboardImg-new.png\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
  }

  console.log('Closing browser in 3 seconds...');
  await page.waitForTimeout(3000);
  await browser.close();
  process.exit(0);
})();
