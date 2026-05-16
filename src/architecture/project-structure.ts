import * as path from 'path';
import type { ArchitectureFileRecord } from './context';
import type { DetectionResult } from './types';

interface ComponentEntryOptions {
  allowFileComponents: boolean;
  excludeArchitectureNoise: boolean;
}

/**
 * Architecture-specific projection over CodeGraph's indexed project structure.
 *
 * This module intentionally consumes existing CodeGraph facts:
 * - indexed files and node counts from QueryBuilder.getAllFiles()
 * - source roots and entry points from ArchitectureDetector package parsers
 *
 * It does not inspect language syntax or the filesystem directly; indexing and
 * language-specific package parsing remain the source of truth.
 */
export class ArchitectureProjectStructure {
  constructor(
    private projectRoot: string,
    private files: ArchitectureFileRecord[],
    private detection: DetectionResult
  ) {}

  selectComponentBasePath(): string {
    if (this.detection.monorepo?.memberDirs.length) {
      return '.';
    }

    const candidates = this.getSourceRootCandidates();
    for (const candidate of candidates) {
      if (this.getFilesInDir(candidate).length === 0) continue;
      if (this.getComponentEntries(candidate, {
        allowFileComponents: false,
        excludeArchitectureNoise: true,
      }).length > 0) {
        return candidate;
      }
    }

    return '.';
  }

  getComponentEntries(basePath: string, options: ComponentEntryOptions): string[] {
    const normalizedBase = this.normalize(basePath);
    const entries = new Map<string, { hasChildren: boolean; isFile: boolean; nodeCount: number }>();

    for (const file of this.files) {
      const filePath = this.normalize(file.path);
      if (!this.isInsideBase(filePath, normalizedBase)) continue;

      const relative = this.relativeToBase(filePath, normalizedBase);
      if (!relative) continue;

      const [entry] = relative.split('/');
      if (!entry) continue;

      const existing = entries.get(entry) ?? { hasChildren: false, isFile: false, nodeCount: 0 };
      existing.hasChildren = existing.hasChildren || relative.includes('/');
      existing.isFile = existing.isFile || relative === entry;
      existing.nodeCount += file.nodeCount;
      entries.set(entry, existing);
    }

    return [...entries.entries()]
      .filter(([entry, info]) => {
        if (options.excludeArchitectureNoise && this.isArchitectureNoise(entry)) return false;
        return info.hasChildren || (options.allowFileComponents && info.isFile);
      })
      .sort((a, b) => {
        const scoreDiff = this.entryPriority(b[0], b[1]) - this.entryPriority(a[0], a[1]);
        if (scoreDiff !== 0) return scoreDiff;
        return a[0].localeCompare(b[0]);
      })
      .map(([entry]) => entry);
  }

  private getSourceRootCandidates(): string[] {
    const candidates: string[] = [];

    for (const pkg of this.detection.packages) {
      for (const sourceDir of pkg.sourceDirs) {
        const rel = this.toRelativePath(sourceDir);
        if (!rel || rel === '.') continue;
        if (this.isBuildOutput(rel)) continue;
        candidates.push(rel);
      }
    }

    for (const fallback of ['src', 'lib', 'source', 'Sources', 'app']) {
      if (!candidates.includes(fallback)) {
        candidates.push(fallback);
      }
    }

    return candidates.filter((candidate, index) => candidates.indexOf(candidate) === index);
  }

  private getFilesInDir(dirPath: string): ArchitectureFileRecord[] {
    const normalizedDir = this.normalize(dirPath);
    return this.files.filter(file => this.isInsideBase(this.normalize(file.path), normalizedDir));
  }

  private isInsideBase(filePath: string, basePath: string): boolean {
    return basePath === '.' || filePath === basePath || filePath.startsWith(basePath + '/');
  }

  private relativeToBase(filePath: string, basePath: string): string {
    if (basePath === '.') return filePath;
    if (filePath === basePath) return '';
    return filePath.slice(basePath.length + 1);
  }

  private entryPriority(entry: string, info: { hasChildren: boolean; isFile: boolean; nodeCount: number }): number {
    const lower = entry.toLowerCase();
    let score = info.nodeCount;
    if (info.hasChildren) score += 1000;
    if (['cli', 'cmd', 'api', 'routes', 'mcp', 'server'].includes(lower)) score += 500;
    if (['core', 'domain', 'architecture', 'graph', 'db', 'storage'].includes(lower)) score += 300;
    if (info.isFile && !info.hasChildren) score -= 500;
    return score;
  }

  private isArchitectureNoise(value: string): boolean {
    const normalized = this.normalize(value).toLowerCase();
    const first = normalized.split('/')[0] ?? normalized;
    return this.isBuildOutput(first)
      || first === 'node_modules'
      || first === 'coverage'
      || first === '__tests__'
      || first === 'test'
      || first === 'tests'
      || first.startsWith('test-')
      || first.endsWith('.test.ts')
      || first.endsWith('.spec.ts');
  }

  private isBuildOutput(value: string): boolean {
    const normalized = this.normalize(value).toLowerCase();
    const first = normalized.split('/')[0] ?? normalized;
    return first === 'dist' || first === 'build' || first === 'out' || first === 'target';
  }

  private toRelativePath(inputPath: string): string {
    const rel = path.isAbsolute(inputPath) ? path.relative(this.projectRoot, inputPath) : inputPath;
    return this.normalize(rel).replace(/^\.\//, '') || '.';
  }

  private normalize(inputPath: string): string {
    if (!inputPath) return '.';
    const rel = path.isAbsolute(inputPath) ? path.relative(this.projectRoot, inputPath) : inputPath;
    const normalized = rel.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '');
    return normalized === '' ? '.' : normalized;
  }
}
