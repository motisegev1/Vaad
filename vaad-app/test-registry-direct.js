const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false }); // Show browser
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log('🚀 Navigating to Registry Page...\n');

  // Navigate to localhost
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 10000 });
  await page.waitForTimeout(1000);

  // Click on registration button
  console.log('🔍 Clicking registration button...');
  await page.click('text=הרשמה');
  await page.waitForTimeout(2000);

  // Check if we're on the registry page by looking for form fields
  const hasForm = await page.locator('input[name="fullName"]').isVisible({ timeout: 5000 });

  if (hasForm) {
    console.log('✅ Successfully navigated to registry form!\n');
  } else {
    console.log('❌ Could not find registry form\n');
    await browser.close();
    return;
  }

  // Test different viewport sizes
  const viewports = [
    { name: 'Desktop', width: 1200, height: 800 },
    { name: 'Tablet', width: 768, height: 1024 },
    { name: 'Mobile Large', width: 640, height: 900 },
    { name: 'Mobile', width: 375, height: 667 },
    { name: 'Mobile Small', width: 320, height: 568 }
  ];

  for (const viewport of viewports) {
    console.log(`📱 Testing ${viewport.name} (${viewport.width}x${viewport.height})...`);

    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height
    });

    await page.waitForTimeout(500);

    // Take screenshot
    const filename = `registry-form-${viewport.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    await page.screenshot({
      path: filename,
      fullPage: true
    });

    console.log(`   ✅ Screenshot saved: ${filename}`);

    // Get form card metrics
    const metrics = await page.evaluate(() => {
      const card = document.querySelector('[class*="registryCard"]');
      const logo = document.querySelector('[class*="logoContainer"]');
      const title = document.querySelector('[class*="appTitle"]');
      const input = document.querySelector('input[name="fullName"]');

      const result = {};

      if (card) {
        const rect = card.getBoundingClientRect();
        const styles = window.getComputedStyle(card);
        result.card = {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          padding: styles.padding,
          borderRadius: styles.borderRadius
        };
      }

      if (logo) {
        const rect = logo.getBoundingClientRect();
        result.logo = {
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      }

      if (title) {
        const styles = window.getComputedStyle(title);
        result.title = {
          fontSize: styles.fontSize,
          lineHeight: styles.lineHeight
        };
      }

      if (input) {
        const rect = input.getBoundingClientRect();
        const styles = window.getComputedStyle(input);
        result.input = {
          height: Math.round(rect.height),
          fontSize: styles.fontSize,
          padding: styles.padding
        };
      }

      return result;
    });

    if (metrics.card) {
      console.log(`   📏 Card: ${metrics.card.width}px × ${metrics.card.height}px`);
      console.log(`   📐 Padding: ${metrics.card.padding}`);
    }
    if (metrics.logo) {
      console.log(`   🎨 Logo: ${metrics.logo.width}px × ${metrics.logo.height}px`);
    }
    if (metrics.input) {
      console.log(`   📝 Input Height: ${metrics.input.height}px (font: ${metrics.input.fontSize})`);
    }

    console.log('');
  }

  console.log('✨ Testing complete!');
  console.log('\n📸 Registry form screenshots saved!');
  console.log('💡 Check the "registry-form-*.png" files to see the responsive design\n');

  await browser.close();
})();
