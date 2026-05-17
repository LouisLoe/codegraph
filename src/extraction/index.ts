/**
 * Extraction compatibility barrel.
 *
 * This entry intentionally exposes the direct in-process parser API for tests
 * and external consumers that explicitly import `src/extraction`. Long-running
 * CodeGraph processes import `./extraction/orchestrator` instead so they do not
 * load web-tree-sitter in the parent process.
 */

export * from './orchestrator';
export { extractFromSource } from './tree-sitter';
export {
  detectLanguage,
  getSupportedLanguages,
  isLanguageSupported,
} from './language-detection';
export {
  initGrammars,
  loadGrammarsForLanguages,
  loadAllGrammars,
  isGrammarLoaded,
} from './grammars';
