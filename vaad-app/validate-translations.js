// Translation validation script
const fs = require('fs');
const path = require('path');

// Read the translations file
const translationsPath = './src/translations/translations.js';
const translationsContent = fs.readFileSync(translationsPath, 'utf-8');

// Extract all translation keys used in Login.jsx
const loginPath = './src/Pages/Account/Login.jsx';
const loginContent = fs.readFileSync(loginPath, 'utf-8');

// Find all t('keyName') patterns
const usedKeysRegex = /t\('([^']+)'\)/g;
const usedKeys = [];
let match;

while ((match = usedKeysRegex.exec(loginContent)) !== null) {
    usedKeys.push(match[1]);
}

console.log('Translation keys used in Login.jsx:');
usedKeys.forEach(key => console.log(`  - ${key}`));
console.log(`\nTotal keys used: ${usedKeys.length}`);

// Simple validation - check if keys appear in translations file
const missingKeys = [];
usedKeys.forEach(key => {
    if (!translationsContent.includes(`${key}:`)) {
        missingKeys.push(key);
    }
});

if (missingKeys.length > 0) {
    console.log('\n❌ Missing translation keys:');
    missingKeys.forEach(key => console.log(`  - ${key}`));
} else {
    console.log('\n✅ All translation keys are present in translations.js');
}

console.log('\nValidation complete!');