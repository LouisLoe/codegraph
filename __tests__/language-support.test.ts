/**
 * Language Support Verification Tests
 * 
 * Tests for Zig, Objective-C, Objective-C++ language support
 * and architecture MCP tool completeness.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { LANGUAGES, DEFAULT_CONFIG } from '../src/types';
import { EXTRACTORS } from '../src/extraction/languages';
import { 
  detectLanguage, 
  isLanguageSupported, 
  getSupportedLanguages,
  EXTENSION_MAP
} from '../src/extraction/grammars';

describe('Language Support: Zig', () => {
  it('should have zig in LANGUAGES array', () => {
    expect(LANGUAGES).toContain('zig');
  });

  it('should have .zig extension mapping', () => {
    expect(EXTENSION_MAP['.zig']).toBe('zig');
  });

  it('should have zig in default include patterns', () => {
    expect(DEFAULT_CONFIG.include).toContain('**/*.zig');
  });

  it('should have zig extractor defined', () => {
    expect(EXTRACTORS.zig).toBeDefined();
    expect(EXTRACTORS.zig).not.toBeNull();
  });

  it('should detect zig language from .zig files', () => {
    expect(detectLanguage('src/main.zig')).toBe('zig');
    expect(detectLanguage('lib/utils.zig')).toBe('zig');
  });

  it('should report zig as supported language', () => {
    expect(isLanguageSupported('zig')).toBe(true);
  });

  it('should include zig in supported languages list', () => {
    expect(getSupportedLanguages()).toContain('zig');
  });
});

describe('Language Support: Objective-C', () => {
  it('should have objective_c in LANGUAGES array', () => {
    expect(LANGUAGES).toContain('objective_c');
  });

  it('should have .m extension mapping', () => {
    expect(EXTENSION_MAP['.m']).toBe('objective_c');
  });

  it('should have objective_c in default include patterns', () => {
    expect(DEFAULT_CONFIG.include).toContain('**/*.m');
  });

  it('should have objective_c extractor defined', () => {
    expect(EXTRACTORS.objective_c).toBeDefined();
    expect(EXTRACTORS.objective_c).not.toBeNull();
  });

  it('should detect objective_c language from .m files', () => {
    expect(detectLanguage('src/main.m')).toBe('objective_c');
    expect(detectLanguage('Classes/AppDelegate.m')).toBe('objective_c');
  });

  it('should report objective_c as supported language', () => {
    expect(isLanguageSupported('objective_c')).toBe(true);
  });

  it('should include objective_c in supported languages list', () => {
    expect(getSupportedLanguages()).toContain('objective_c');
  });
});

describe('Language Support: Objective-C++', () => {
  it('should have objective_cpp in LANGUAGES array', () => {
    expect(LANGUAGES).toContain('objective_cpp');
  });

  it('should have .mm extension mapping', () => {
    expect(EXTENSION_MAP['.mm']).toBe('objective_cpp');
  });

  it('should have objective_cpp in default include patterns', () => {
    expect(DEFAULT_CONFIG.include).toContain('**/*.mm');
  });

  it('should have objective_cpp extractor defined', () => {
    expect(EXTRACTORS.objective_cpp).toBeDefined();
    expect(EXTRACTORS.objective_cpp).not.toBeNull();
  });

  it('should detect objective_cpp language from .mm files', () => {
    expect(detectLanguage('src/main.mm')).toBe('objective_cpp');
    expect(detectLanguage('Classes/AppDelegate.mm')).toBe('objective_cpp');
  });

  it('should report objective_cpp as supported language', () => {
    expect(isLanguageSupported('objective_cpp')).toBe(true);
  });

  it('should include objective_cpp in supported languages list', () => {
    expect(getSupportedLanguages()).toContain('objective_cpp');
  });
});

describe('Language Extractor Configurations', () => {
  it('zig extractor should have required fields', () => {
    const extractor = EXTRACTORS.zig!;
    expect(extractor.functionTypes).toBeDefined();
    expect(extractor.callTypes).toBeDefined();
    expect(extractor.importTypes).toBeDefined();
  });

  it('objective_c extractor should have required fields', () => {
    const extractor = EXTRACTORS.objective_c!;
    expect(extractor.functionTypes).toBeDefined();
    expect(extractor.classTypes).toBeDefined();
    expect(extractor.methodTypes).toBeDefined();
    expect(extractor.callTypes).toBeDefined();
    expect(extractor.importTypes).toBeDefined();
  });

  it('objective_cpp extractor should be defined and have same config as objective_c', () => {
    // objective_cpp exports the same extractor config as objective_c
    // since they share the same grammar and parsing logic
    expect(EXTRACTORS.objective_cpp).toBeDefined();
    expect(EXTRACTORS.objective_cpp).toBe(EXTRACTORS.objective_c);
  });
});
