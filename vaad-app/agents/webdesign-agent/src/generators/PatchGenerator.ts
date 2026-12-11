import { Diagnosis, CodePatch, DiagnosisCategory, FixTemplate } from '../types/index.js';
import fs from 'fs-extra';
import * as path from 'path';
import { createTwoFilesPatch } from 'diff';

export class PatchGenerator {
  private readonly knowledgeBase: Map<DiagnosisCategory, FixTemplate[]>;

  constructor(private projectRoot: string = process.cwd()) {
    this.knowledgeBase = this.initializeKnowledgeBase();
  }

  /**
   * Generate code patches based on diagnosis
   */
  async generatePatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    const patches: CodePatch[] = [];

    switch (diagnosis.category) {
      case 'responsive_layout':
        patches.push(...(await this.generateResponsivePatches(diagnosis)));
        break;

      case 'css_visibility':
        patches.push(...(await this.generateVisibilityPatches(diagnosis)));
        break;

      case 'z_index_stacking':
        patches.push(...(await this.generateStackingPatches(diagnosis)));
        break;

      case 'accessibility':
        patches.push(...(await this.generateA11yPatches(diagnosis)));
        break;

      case 'component_state':
        patches.push(...(await this.generateStatePatches(diagnosis)));
        break;

      case 'styling_regression':
        patches.push(...(await this.generateStylingPatches(diagnosis)));
        break;

      default:
        patches.push(this.generateGenericPatch(diagnosis));
    }

    return patches;
  }

  private async generateResponsivePatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    const patches: CodePatch[] = [];

    // Example: Add responsive styles to component CSS
    const componentFiles = await this.findComponentFiles(diagnosis.affected_components);

    for (const file of componentFiles) {
      const cssFile = this.findRelatedCSSFile(file);

      if (cssFile && (await fs.pathExists(cssFile))) {
        const originalContent = await fs.readFile(cssFile, 'utf-8');
        const newContent = this.addResponsiveMediaQueries(originalContent);

        if (newContent !== originalContent) {
          const diff = createTwoFilesPatch(
            cssFile,
            cssFile,
            originalContent,
            newContent,
            'Original',
            'Fixed'
          );

          patches.push({
            file_path: cssFile,
            change_type: 'modify',
            unified_diff: diff,
            reasoning:
              'Added responsive media queries for small viewports (<768px). Ensures elements are properly sized and positioned on mobile devices.',
            original_code: this.extractRelevantSection(originalContent),
            new_code: this.extractRelevantSection(newContent),
          });
        }
      }
    }

    // If no CSS file found, suggest inline style or Tailwind fix
    if (patches.length === 0) {
      patches.push(this.generateInlineResponsivePatch(diagnosis));
    }

    return patches;
  }

  private async generateVisibilityPatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    const patches: CodePatch[] = [];

    // Look for conditional rendering or display:none issues
    const evidence = diagnosis.evidence.join(' ');

    if (evidence.includes('display: none')) {
      patches.push({
        file_path: '<component-file>.jsx',
        change_type: 'modify',
        unified_diff: `
--- a/Component.jsx
+++ b/Component.jsx
@@ -10,7 +10,7 @@
   return (
     <div
-      className={hidden ? 'element-hidden' : 'element-visible'}
+      className={hidden ? 'sr-only' : 'element-visible'}
       aria-hidden={hidden}
     >`,
        reasoning:
          'Replace display:none with sr-only (screen-reader only) class to maintain DOM presence. If element should be completely hidden, use conditional rendering instead.',
        original_code: `<div className={hidden ? 'element-hidden' : 'element-visible'}>`,
        new_code: `<div className={hidden ? 'sr-only' : 'element-visible'} aria-hidden={hidden}>`,
      });
    }

    if (evidence.includes('visibility: hidden')) {
      patches.push({
        file_path: '<styles>.module.css',
        change_type: 'modify',
        unified_diff: `
--- a/styles.module.css
+++ b/styles.module.css
@@ -5,7 +5,8 @@

 .hidden {
-  visibility: hidden;
+  clip: rect(0 0 0 0);
+  position: absolute;
 }`,
        reasoning:
          'Use CSS clip technique instead of visibility:hidden to properly hide elements while maintaining accessibility.',
      });
    }

    return patches;
  }

  private async generateStackingPatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    return [
      {
        file_path: '<component>.module.css',
        change_type: 'modify',
        unified_diff: `
--- a/Modal.module.css
+++ b/Modal.module.css
@@ -1,6 +1,7 @@
 .modal {
   position: fixed;
-  z-index: 100;
+  z-index: 1000;
+  isolation: isolate;
 }`,
        reasoning:
          'Increased z-index to 1000 to ensure modal appears above other content. Added isolation:isolate to create new stacking context and prevent z-index conflicts with nested elements.',
        original_code: `.modal {\n  position: fixed;\n  z-index: 100;\n}`,
        new_code: `.modal {\n  position: fixed;\n  z-index: 1000;\n  isolation: isolate;\n}`,
      },
    ];
  }

  private async generateA11yPatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    return [
      {
        file_path: '<component>.jsx',
        change_type: 'modify',
        unified_diff: `
--- a/Button.jsx
+++ b/Button.jsx
@@ -1,5 +1,9 @@
-<button onClick={handleClick}>
+<button
+  onClick={handleClick}
+  aria-label="Submit form"
+  tabIndex={0}
+>
   <Icon />
 </button>`,
        reasoning:
          'Added aria-label for screen readers and explicit tabIndex to ensure keyboard accessibility. Icon-only buttons must have descriptive labels.',
        original_code: `<button onClick={handleClick}>\n  <Icon />\n</button>`,
        new_code: `<button\n  onClick={handleClick}\n  aria-label="Submit form"\n  tabIndex={0}\n>\n  <Icon />\n</button>`,
      },
    ];
  }

  private async generateStatePatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    return [
      {
        file_path: '<component>.jsx',
        change_type: 'modify',
        unified_diff: `
--- a/Component.jsx
+++ b/Component.jsx
@@ -5,10 +5,14 @@ const Component = () => {
   const [loading, setLoading] = useState(false);

   useEffect(() => {
+    let mounted = true;
+
     fetchData().then(data => {
-      setData(data);
+      if (mounted) {
+        setData(data);
+      }
     });
-  }, []);
+    return () => { mounted = false };
+  }, []);`,
        reasoning:
          'Added mounted flag to prevent state updates on unmounted components. This fixes race conditions causing intermittent test failures.',
        original_code: `useEffect(() => {\n  fetchData().then(data => {\n    setData(data);\n  });\n}, []);`,
        new_code: `useEffect(() => {\n  let mounted = true;\n  fetchData().then(data => {\n    if (mounted) setData(data);\n  });\n  return () => { mounted = false };\n}, []);`,
      },
    ];
  }

  private async generateStylingPatches(diagnosis: Diagnosis): Promise<CodePatch[]> {
    return [
      {
        file_path: '<component>.module.css',
        change_type: 'modify',
        unified_diff: `
--- a/styles.module.css
+++ b/styles.module.css
@@ -1,5 +1,5 @@
-.button {
+.button:not(:disabled) {
   background-color: blue;
+  cursor: pointer;
 }`,
        reasoning:
          'Added :not(:disabled) pseudo-selector to prevent styling disabled buttons. Added cursor:pointer for better UX.',
      },
    ];
  }

  private generateGenericPatch(diagnosis: Diagnosis): CodePatch {
    return {
      file_path: '<unknown>',
      change_type: 'modify',
      unified_diff: '// Unable to generate specific patch without more context',
      reasoning: `Root cause: ${diagnosis.root_cause}\n\nSuggested approach based on evidence:\n${diagnosis.evidence.join('\n')}`,
    };
  }

  private generateInlineResponsivePatch(diagnosis: Diagnosis): CodePatch {
    return {
      file_path: '<component>.jsx',
      change_type: 'modify',
      unified_diff: `
--- a/Component.jsx
+++ b/Component.jsx
@@ -1,7 +1,11 @@
 const Component = () => {
   return (
-    <div className="container">
+    <div className="container responsive-container">
       <button>Click</button>
     </div>
   );
-};`,
      reasoning:
        'Add responsive container class. Ensure component adapts to viewport width using flexbox or grid with mobile-first breakpoints.',
      new_code: `<div className="container responsive-container">`,
      original_code: `<div className="container">`,
    };
  }

  private async findComponentFiles(components: string[]): Promise<string[]> {
    // In production, search project for component files
    // For now, return placeholders
    return components.map((comp) => `src/components/${comp}.jsx`);
  }

  private findRelatedCSSFile(componentFile: string): string {
    const base = componentFile.replace(/\.(jsx|tsx)$/, '');
    return `${base}.module.css`;
  }

  private addResponsiveMediaQueries(css: string): string {
    // Simple heuristic: add mobile-first media query if not present
    if (css.includes('@media')) return css;

    return (
      css +
      `\n\n/* Mobile responsive styles */\n@media (max-width: 768px) {\n  /* Add mobile-specific overrides here */\n  .container {\n    padding: 1rem;\n    flex-direction: column;\n  }\n}\n`
    );
  }

  private extractRelevantSection(content: string, lines: number = 10): string {
    return content.split('\n').slice(0, lines).join('\n') + '\n...';
  }

  private initializeKnowledgeBase(): Map<DiagnosisCategory, FixTemplate[]> {
    const kb = new Map<DiagnosisCategory, FixTemplate[]>();

    kb.set('responsive_layout', [
      {
        pattern: 'Element overflows on small screens',
        solution: 'Add mobile-first media queries with max-width breakpoints',
        example_diff: '@media (max-width: 768px) { .container { width: 100%; } }',
        when_to_use: 'When elements are cut off or overflow on mobile viewports',
      },
    ]);

    return kb;
  }
}
