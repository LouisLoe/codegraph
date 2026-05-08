import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageDependency, PackageEcosystem } from '../types';
import type { PackageParser } from './index';

export class CppParser implements PackageParser {
  ecosystem: PackageEcosystem = 'cmake';
  manifestFilenames = ['CMakeLists.txt', 'WORKSPACE', 'MODULE.bazel', 'meson.build'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const hasWorkspace = fs.existsSync(path.join(projectRoot, 'WORKSPACE'));
    const hasModuleBazel = fs.existsSync(path.join(projectRoot, 'MODULE.bazel'));
    if (hasWorkspace || hasModuleBazel) {
      return this.parseBazel(projectRoot);
    }

    const cmakeLists = this.findCMakeFiles(projectRoot);
    if (cmakeLists.length > 0) {
      return this.parseCMake(projectRoot, cmakeLists);
    }

    const mesonFiles = this.findMesonFiles(projectRoot);
    if (mesonFiles.length > 0) {
      return this.parseMeson(projectRoot, mesonFiles);
    }

    return [];
  }

  private parseBazel(projectRoot: string): PackageManifest[] {
    const packages: PackageManifest[] = [];
    const buildFiles = this.findFilesRecursive(projectRoot, (name) => name === 'BUILD' || name === 'BUILD.bazel');

    if (buildFiles.length === 0) return [];

    for (const bf of buildFiles) {
      const content = fs.readFileSync(bf, 'utf-8');
      const relDir = path.relative(projectRoot, path.dirname(bf)) || '.';
      const isRoot = relDir === '.';

      const targets = this.extractBazelTargets(content);
      const deps = this.extractBazelDeps(content);

      const pkg: PackageManifest = {
        ecosystem: 'bazel',
        name: isRoot ? path.basename(projectRoot) : path.basename(relDir),
        rootDir: relDir,
        manifestFile: path.relative(projectRoot, bf),
        entryPoints: targets.filter((t) => t.kind === 'binary').map((t) => t.name),
        sourceDirs: [relDir],
        dependencies: deps,
        isMonorepoRoot: isRoot && buildFiles.length > 1,
        monorepoTool: buildFiles.length > 1 ? 'bazel' : undefined,
        confidence: 0.80,
      };
      packages.push(pkg);
    }

    return packages;
  }

  private extractBazelTargets(content: string): Array<{ name: string; kind: string }> {
    const targets: Array<{ name: string; kind: string }> = [];
    const ruleRegex = /^(cc_library|cc_binary|cc_test)\s*\(\s*name\s*=\s*"([^"]+)"/gm;
    let match: RegExpExecArray | null;
    while ((match = ruleRegex.exec(content)) !== null) {
      const kind = match[1] === 'cc_binary' ? 'binary' : match[1] === 'cc_test' ? 'test' : 'library';
      const name = match[2] ?? '';
      targets.push({ kind, name });
    }
    return targets;
  }

  private extractBazelDeps(content: string): PackageDependency[] {
    const deps: PackageDependency[] = [];
    const depRegex = /"([^"]+)"/g;
    const depsBlockRegex = /deps\s*=\s*\[([^\]]*)\]/g;
    let blockMatch: RegExpExecArray | null;
    while ((blockMatch = depsBlockRegex.exec(content)) !== null) {
      const block = blockMatch[1] ?? '';
      let depMatch: RegExpExecArray | null;
      depRegex.lastIndex = 0;
      while ((depMatch = depRegex.exec(block)) !== null) {
        const dep = depMatch[1] ?? '';
        const isInternal = dep.startsWith('//') || dep.startsWith(':');
        deps.push({
          name: dep,
          isInternal,
          targetPackageDir: isInternal ? dep.replace(/^\/\//, '').replace(/:.*/, '') : undefined,
          kind: 'build',
        });
      }
    }
    return deps;
  }

  private parseCMake(projectRoot: string, cmakeFiles: string[]): PackageManifest[] {
    const packages: PackageManifest[] = [];
    const excludePatterns = ['/build/', '/_deps/', '/cmake-build-'];

    const filteredFiles = cmakeFiles.filter(
      (f) => !excludePatterns.some((p) => f.includes(p))
    );

    if (filteredFiles.length === 0) return [];

    for (const cf of filteredFiles) {
      const content = fs.readFileSync(cf, 'utf-8');
      const relDir = path.relative(projectRoot, path.dirname(cf)) || '.';
      const isRoot = cf === filteredFiles[0] && relDir === '.';

      const projectName = this.extractCMakeProjectName(content);
      const executables = this.extractCMakeExecutables(content);
      const subdirs = this.extractCMakeSubdirectories(content);
      const findPackages = this.extractCMakeFindPackages(content);

      const deps: PackageDependency[] = findPackages.map((fp) => ({
        name: fp,
        isInternal: false,
        kind: 'build' as const,
      }));

      const hasSubdirs = subdirs.length > 0;
      const pkg: PackageManifest = {
        ecosystem: 'cmake',
        name: projectName || (isRoot ? path.basename(projectRoot) : path.basename(relDir)),
        rootDir: relDir,
        manifestFile: path.relative(projectRoot, cf),
        entryPoints: executables,
        sourceDirs: [relDir],
        dependencies: deps,
        isMonorepoRoot: isRoot && hasSubdirs,
        monorepoTool: isRoot && hasSubdirs ? 'cmake' : undefined,
        confidence: projectName ? 0.80 : 0.5,
      };
      packages.push(pkg);
    }

    return packages;
  }

  private extractCMakeProjectName(content: string): string | null {
    const match = content.match(/project\s*\(\s*([^\s)\r\n]+)/i);
    return match?.[1] ?? null;
  }

  private extractCMakeExecutables(content: string): string[] {
    const result: string[] = [];
    const regex = /add_executable\s*\(\s*([^\s)\r\n]+)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) result.push(val);
    }
    return result;
  }

  private extractCMakeSubdirectories(content: string): string[] {
    const result: string[] = [];
    const regex = /add_subdirectory\s*\(\s*([^\s)\r\n]+)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) result.push(val);
    }
    return result;
  }

  private extractCMakeFindPackages(content: string): string[] {
    const result: string[] = [];
    const regex = /find_package\s*\(\s*([^\s)\r\n]+)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) result.push(val);
    }
    return result;
  }

  private parseMeson(projectRoot: string, mesonFiles: string[]): PackageManifest[] {
    const packages: PackageManifest[] = [];

    for (const mf of mesonFiles) {
      const content = fs.readFileSync(mf, 'utf-8');
      const relDir = path.relative(projectRoot, path.dirname(mf)) || '.';
      const isRoot = mf === mesonFiles[0] && relDir === '.';

      const projectName = this.extractMesonProjectName(content);
      const subdirs = this.extractMesonSubdirs(content);

      const pkg: PackageManifest = {
        ecosystem: 'cmake',
        name: projectName || (isRoot ? path.basename(projectRoot) : path.basename(relDir)),
        rootDir: relDir,
        manifestFile: path.relative(projectRoot, mf),
        entryPoints: this.extractMesonExecutables(content),
        sourceDirs: [relDir],
        dependencies: [],
        isMonorepoRoot: isRoot && subdirs.length > 0,
        monorepoTool: isRoot && subdirs.length > 0 ? 'meson' : undefined,
        confidence: projectName ? 0.75 : 0.5,
      };
      packages.push(pkg);
    }

    return packages;
  }

  private extractMesonProjectName(content: string): string | null {
    const match = content.match(/project\s*\(\s*'([^']+)'/);
    if (match?.[1] !== undefined) return match[1];
    const match2 = content.match(/project\s*\(\s*"([^"]+)"/);
    return match2?.[1] ?? null;
  }

  private extractMesonSubdirs(content: string): string[] {
    const result: string[] = [];
    const regex = /subdir\s*\(\s*'([^']+)'\)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) result.push(val);
    }
    return result;
  }

  private extractMesonExecutables(content: string): string[] {
    const result: string[] = [];
    const regex = /executable\s*\(\s*'([^']+)'/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) result.push(val);
    }
    return result;
  }

  private findCMakeFiles(projectRoot: string): string[] {
    const results: string[] = [];
    this.walkDir(projectRoot, projectRoot, results, (name) => name === 'CMakeLists.txt');
    return results;
  }

  private findMesonFiles(projectRoot: string): string[] {
    const results: string[] = [];
    this.walkDir(projectRoot, projectRoot, results, (name) => name === 'meson.build');
    return results;
  }

  private findFilesRecursive(root: string, predicate: (name: string) => boolean): string[] {
    const results: string[] = [];
    this.walkDir(root, root, results, predicate);
    return results;
  }

  private walkDir(root: string, current: string, results: string[], predicate: (name: string) => boolean): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(current, entry.name);
      if (entry.isFile() && predicate(entry.name)) {
        results.push(full);
      } else if (entry.isDirectory()) {
        this.walkDir(root, full, results, predicate);
      }
    }
  }
}
