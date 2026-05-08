import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, MonorepoInfo, FrameworkInfo, ContainerRole, ArchitecturePattern, DetectionResult } from './types';
import { PACKAGE_PARSERS } from './parsers/index';

export class ArchitectureDetector {
  constructor(
    private projectRoot: string,
    private detectedFrameworks: string[]
  ) {}

  detect(): DetectionResult {
    const packages = this.detectPackages();
    const monorepo = this.detectMonorepo(packages);
    const frameworks = this.detectFrameworkRoles();
    if (packages.length === 0) {
      this.augmentWithDirectoryHeuristics(packages);
    }
    const pattern = this.inferArchitecturePattern(packages, monorepo, frameworks);
    const confidence = this.calculateConfidence(packages, monorepo);
    return { packages, monorepo, frameworks, architecturePattern: pattern, confidence };
  }

  private detectPackages(): PackageManifest[] {
    const allPackages: PackageManifest[] = [];
    for (const parser of PACKAGE_PARSERS) {
      try {
        const results = parser.detectAndParse(this.projectRoot);
        allPackages.push(...results);
      } catch {
        continue;
      }
    }

    const deduped = new Map<string, PackageManifest>();
    for (const pkg of allPackages) {
      const key = `${pkg.rootDir}::${pkg.ecosystem}`;
      const existing = deduped.get(key);
      if (!existing || pkg.confidence > existing.confidence) {
        deduped.set(key, pkg);
      }
    }

    const packages = Array.from(deduped.values());
    this.resolveInternalDependencies(packages);
    return packages;
  }

  private resolveInternalDependencies(packages: PackageManifest[]): void {
    const byRootDir = new Map<string, PackageManifest>();
    const byName = new Map<string, PackageManifest>();
    for (const pkg of packages) {
      byRootDir.set(pkg.rootDir, pkg);
      byName.set(pkg.name, pkg);
    }

    for (const pkg of packages) {
      for (const dep of pkg.dependencies) {
        if (dep.isInternal) {
          if (dep.targetPackageDir) {
            const resolved = path.resolve(pkg.rootDir, dep.targetPackageDir);
            const target = byRootDir.get(resolved);
            if (target) {
              dep.targetPackageDir = target.rootDir;
            }
          } else {
            const target = byName.get(dep.name);
            if (target) {
              dep.targetPackageDir = target.rootDir;
            }
          }
        }
      }
    }
  }

  private detectMonorepo(packages: PackageManifest[]): MonorepoInfo | null {
    const explicitRoot = packages.find(p => p.isMonorepoRoot && p.monorepoTool);
    if (explicitRoot) {
      const memberDirs = packages
        .filter(p => p.rootDir !== explicitRoot.rootDir)
        .map(p => p.rootDir);
      return {
        tool: explicitRoot.monorepoTool!,
        rootDir: explicitRoot.rootDir,
        memberGlobs: [],
        memberDirs,
      };
    }

    const topLevelDirs = new Set<string>();
    for (const pkg of packages) {
      const rel = path.relative(this.projectRoot, pkg.rootDir);
      const parts = rel.split(path.sep);
      if (parts.length > 1 || (parts.length === 1 && parts[0] !== '.')) {
        topLevelDirs.add(path.join(this.projectRoot, parts[0]!));
      }
    }

    if (topLevelDirs.size >= 2) {
      return {
        tool: 'implicit',
        rootDir: this.projectRoot,
        memberGlobs: [],
        memberDirs: Array.from(topLevelDirs),
      };
    }

    return null;
  }

  private detectFrameworkRoles(): FrameworkInfo[] {
    const roleMap: Record<string, ContainerRole> = {
      react: 'web_frontend',
      next: 'web_frontend',
      svelte: 'web_frontend',
      vue: 'web_frontend',
      express: 'api_server',
      fastify: 'api_server',
      koa: 'api_server',
      hapi: 'api_server',
      django: 'api_server',
      flask: 'api_server',
      fastapi: 'api_server',
      spring: 'api_server',
      rails: 'api_server',
      celery: 'background_worker',
      bull: 'background_worker',
      sidekiq: 'background_worker',
    };

    const frameworks: FrameworkInfo[] = [];
    for (const fw of this.detectedFrameworks) {
      const role = roleMap[fw] || 'library';
      frameworks.push({
        name: fw,
        role,
        evidence: [`detected framework: ${fw}`],
      });
    }
    return frameworks;
  }

  private augmentWithDirectoryHeuristics(packages: PackageManifest[]): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(this.projectRoot, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;
      const dirPath = path.join(this.projectRoot, entry.name);
      packages.push({
        ecosystem: 'npm',
        name: entry.name,
        rootDir: dirPath,
        manifestFile: '',
        entryPoints: [],
        sourceDirs: [],
        dependencies: [],
        isMonorepoRoot: false,
        confidence: 0.4,
      });
    }
  }

  private inferArchitecturePattern(
    packages: PackageManifest[],
    monorepo: MonorepoInfo | null,
    frameworks: FrameworkInfo[]
  ): ArchitecturePattern {
    if (monorepo) return 'monorepo';

    const roles = new Set(frameworks.map(f => f.role));
    if (roles.has('api_server') && roles.has('web_frontend')) return 'fullstack_spa';
    if (roles.has('api_server')) return 'monolith';

    const entryPoints = packages.reduce((sum, p) => sum + p.entryPoints.length, 0);
    if (entryPoints > 2) return 'microservices';

    return 'unknown';
  }

  private calculateConfidence(packages: PackageManifest[], monorepo: MonorepoInfo | null): number {
    if (packages.length === 0) return 0.2;

    const avg = packages.reduce((sum, p) => sum + p.confidence, 0) / packages.length;
    const bonus = monorepo ? 0.1 : 0;
    return Math.min(avg + bonus, 1.0);
  }
}
