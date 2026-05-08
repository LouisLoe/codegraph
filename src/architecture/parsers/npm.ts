import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageDependency } from '../types';
import type { PackageParser } from './index';

export class NpmParser implements PackageParser {
  ecosystem = 'npm' as const;
  manifestFilenames = ['package.json'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const manifests: PackageManifest[] = [];
    const packageFiles = this.findPackageFiles(projectRoot);

    for (const pkgFile of packageFiles) {
      try {
        const manifest = this.parsePackageJson(pkgFile, projectRoot);
        if (manifest) {
          manifests.push(manifest);
        }
      } catch {
        continue;
      }
    }

    return manifests;
  }

  private findPackageFiles(projectRoot: string): string[] {
    const results: string[] = [];
    const queue: string[] = [projectRoot];

    while (queue.length > 0) {
      const dir = queue.shift()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (entry.name === 'node_modules') continue;
        if (entry.name.startsWith('.') && entry.name !== '.pnpm-workspace') continue;

        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          queue.push(fullPath);
        } else if (entry.name === 'package.json') {
          results.push(fullPath);
        }
      }
    }

    return results;
  }

  private parsePackageJson(pkgFile: string, _projectRoot: string): PackageManifest | null {
    const content = fs.readFileSync(pkgFile, 'utf-8');
    const json = JSON.parse(content);
    const rootDir = path.dirname(pkgFile);

    const name = json.name || '';
    const version = json.version || undefined;

    const isMonorepoRoot = !!(json.workspaces) || this.pnpmWorkspaceExists(rootDir);
    const monorepoTool = this.detectMonorepoTool(rootDir, json);

    const entryPoints = this.extractEntryPoints(json, rootDir);
    const sourceDirs = this.inferSourceDirs(entryPoints, rootDir);

    const dependencies: PackageDependency[] = [];

    if (json.dependencies) {
      this.extractDeps(json.dependencies, 'runtime', dependencies);
    }
    if (json.devDependencies) {
      this.extractDeps(json.devDependencies, 'dev', dependencies);
    }
    if (json.peerDependencies) {
      this.extractDeps(json.peerDependencies, 'peer', dependencies);
    }

    const confidence = name ? 0.95 : 0.7;

    return {
      ecosystem: 'npm',
      name: name || path.basename(rootDir),
      version,
      rootDir,
      manifestFile: pkgFile,
      entryPoints,
      sourceDirs,
      dependencies,
      isMonorepoRoot,
      monorepoTool,
      confidence,
    };
  }

  private extractEntryPoints(json: Record<string, unknown>, rootDir: string): string[] {
    const entryPoints: string[] = [];

    if (json.exports) {
      const exports = json.exports as Record<string, unknown>;
      if (typeof exports === 'object') {
        for (const [key, value] of Object.entries(exports)) {
          if (key === '.') {
            this.resolveExportValue(value, entryPoints);
          }
        }
      }
    }

    if (entryPoints.length === 0 && json.module) {
      entryPoints.push(json.module as string);
    }

    if (entryPoints.length === 0 && json.main) {
      entryPoints.push(json.main as string);
    }

    if (json.bin) {
      const bin = json.bin as Record<string, unknown> | string;
      if (typeof bin === 'string') {
        entryPoints.push(bin);
      } else if (typeof bin === 'object') {
        for (const value of Object.values(bin)) {
          if (typeof value === 'string') {
            entryPoints.push(value);
          }
        }
      }
    }

    if (entryPoints.length === 0) {
      const defaultIndex = path.join(rootDir, 'index.js');
      if (fs.existsSync(defaultIndex)) {
        entryPoints.push('index.js');
      }
    }

    return entryPoints;
  }

  private resolveExportValue(value: unknown, entryPoints: string[]): void {
    if (typeof value === 'string') {
      entryPoints.push(value);
    } else if (typeof value === 'object' && value !== null) {
      const obj = value as Record<string, unknown>;
      const importPath = obj.import || obj.default;
      if (typeof importPath === 'string') {
        entryPoints.push(importPath);
      } else if (obj.default && typeof obj.default === 'object') {
        this.resolveExportValue(obj.default, entryPoints);
      }
    }
  }

  private inferSourceDirs(entryPoints: string[], rootDir: string): string[] {
    const dirs = new Set<string>();

    for (const ep of entryPoints) {
      const dir = path.dirname(ep);
      if (dir && dir !== '.') {
        dirs.add(dir);
      }
    }

    const srcDir = path.join(rootDir, 'src');
    if (fs.existsSync(srcDir)) {
      dirs.add('src');
    }

    const libDir = path.join(rootDir, 'lib');
    if (fs.existsSync(libDir)) {
      dirs.add('lib');
    }

    if (dirs.size === 0) {
      dirs.add('.');
    }

    return Array.from(dirs);
  }

  private detectMonorepoTool(rootDir: string, json: Record<string, unknown>): string | undefined {
    if (this.pnpmWorkspaceExists(rootDir)) return 'pnpm';
    if (fs.existsSync(path.join(rootDir, 'lerna.json'))) return 'lerna';
    if (fs.existsSync(path.join(rootDir, 'nx.json'))) return 'nx';
    if (fs.existsSync(path.join(rootDir, 'turbo.json'))) return 'turborepo';
    if (json.workspaces) return 'npm-yarn';
    return undefined;
  }

  private pnpmWorkspaceExists(rootDir: string): boolean {
    return fs.existsSync(path.join(rootDir, 'pnpm-workspace.yaml'))
      || fs.existsSync(path.join(rootDir, 'pnpm-workspace.yml'));
  }

  private extractDeps(
    deps: Record<string, string>,
    kind: 'runtime' | 'dev' | 'peer',
    result: PackageDependency[],
  ): void {
    for (const [depName, version] of Object.entries(deps)) {
      const isInternal = version.startsWith('file:') || version.startsWith('link:');
      const isWorkspace = version.startsWith('workspace:');
      result.push({
        name: depName,
        versionConstraint: version,
        isInternal: isInternal || isWorkspace,
        kind,
      });
    }
  }
}
