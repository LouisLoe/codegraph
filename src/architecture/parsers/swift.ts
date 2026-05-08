import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageDependency, PackageEcosystem } from '../types';
import type { PackageParser } from './index';

interface SwiftTarget {
  name: string;
  dependencies: string[];
  kind: 'target' | 'executableTarget' | 'testTarget';
}

interface SwiftProduct {
  name: string;
  kind: 'library' | 'executable';
}

function extractPackageName(content: string): string | undefined {
  const match = content.match(/Package\s*\([^)]*?name\s*:\s*"([^"]+)"/s);
  return match ? match[1] : undefined;
}

function extractUrlDependencies(content: string): PackageDependency[] {
  const deps: PackageDependency[] = [];
  const regex = /\.package\s*\(\s*url\s*:\s*"([^"]+)"[^)]*?(?:from\s*:\s*"([^"]+)")?[^)]*\)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    const url = match[1]!;
    const version = match[2] || undefined;
    const lastSegment = url.split('/').pop();
    const name = (lastSegment?.replace('.git', '') || url) as string;

    deps.push({
      name,
      versionConstraint: version,
      isInternal: false,
      kind: 'runtime',
    });
  }

  return deps;
}

function extractPathDependencies(content: string): PackageDependency[] {
  const deps: PackageDependency[] = [];
  const regex = /\.package\s*\(\s*path\s*:\s*"([^"]+)"\s*\)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    const depPath = match[1]!;

    deps.push({
      name: path.basename(depPath),
      isInternal: true,
      targetPackageDir: depPath,
      kind: 'runtime',
    });
  }

  return deps;
}

function extractProducts(content: string): SwiftProduct[] {
  const products: SwiftProduct[] = [];
  const libRegex = /\.library\s*\(\s*name\s*:\s*"([^"]+)"/g;
  const exeRegex = /\.executable\s*\(\s*name\s*:\s*"([^"]+)"/g;
  let match: RegExpExecArray | null;

  while ((match = libRegex.exec(content)) !== null) {
    products.push({ name: match[1]!, kind: 'library' });
  }

  while ((match = exeRegex.exec(content)) !== null) {
    products.push({ name: match[1]!, kind: 'executable' });
  }

  return products;
}

function extractTargets(content: string): SwiftTarget[] {
  const targets: SwiftTarget[] = [];
  const patterns: Array<{ regex: RegExp; kind: SwiftTarget['kind'] }> = [
    { regex: /\.target\s*\(\s*name\s*:\s*"([^"]+)"[^)]*?(?:dependencies\s*:\s*\[([^\]]*)\])?[^)]*\)/gs, kind: 'target' },
    { regex: /\.executableTarget\s*\(\s*name\s*:\s*"([^"]+)"[^)]*?(?:dependencies\s*:\s*\[([^\]]*)\])?[^)]*\)/gs, kind: 'executableTarget' },
    { regex: /\.testTarget\s*\(\s*name\s*:\s*"([^"]+)"[^)]*?(?:dependencies\s*:\s*\[([^\]]*)\])?[^)]*\)/gs, kind: 'testTarget' },
  ];

  for (const { regex, kind } of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const name = match[1];
      const depsStr = match[2] || '';
      const targetDeps: string[] = [];

      const depMatches = depsStr.matchAll(/"([^"]+)"/g);
      for (const dm of depMatches) {
        targetDeps.push(dm[1]!);
      }

      targets.push({ name: name!, dependencies: targetDeps, kind });
    }
  }

  return targets;
}

export class SwiftParser implements PackageParser {
  ecosystem: PackageEcosystem = 'spm';
  manifestFilenames: string[] = ['Package.swift'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const manifests: PackageManifest[] = [];

    const findPackageSwiftFiles = (dir: string): string[] => {
      const results: string[] = [];
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return results;
      }

      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (entry.name === '.build' || entry.name === '.swiftpm' || entry.name === '.git') {
            continue;
          }
          results.push(...findPackageSwiftFiles(path.join(dir, entry.name)));
        } else if (entry.name === 'Package.swift') {
          results.push(path.join(dir, entry.name));
        }
      }

      return results;
    };

    const packageFiles = findPackageSwiftFiles(projectRoot);

    for (const packageFile of packageFiles) {
      let content: string;
      try {
        content = fs.readFileSync(packageFile, 'utf-8');
      } catch {
        continue;
      }

      const rootDir = path.dirname(packageFile);
      const name = extractPackageName(content) || path.basename(rootDir);
      const urlDeps = extractUrlDependencies(content);
      const pathDeps = extractPathDependencies(content);
      const products = extractProducts(content);
      const targets = extractTargets(content);

      const dependencies: PackageDependency[] = [...urlDeps, ...pathDeps];

      const entryPoints: string[] = [];
      for (const product of products) {
        if (product.kind === 'executable') {
          entryPoints.push(`Sources/${product.name}/main.swift`);
        }
      }

      if (entryPoints.length === 0) {
        for (const target of targets) {
          if (target.kind === 'executableTarget') {
            entryPoints.push(`Sources/${target.name}/main.swift`);
          }
        }
      }

      if (entryPoints.length === 0 && targets.length > 0) {
        const firstTarget = targets[0]!;
        entryPoints.push(`Sources/${firstTarget.name}`);
      }

      const hasLocalDeps = pathDeps.length > 0;
      const hasManyTargets = targets.length > 1;
      const isMonorepoRoot = hasLocalDeps || hasManyTargets;

      const sourceDirs = targets.length > 0
        ? targets
            .filter(t => t.kind !== 'testTarget')
            .map(t => `Sources/${t.name}`)
        : ['Sources'];

      manifests.push({
        ecosystem: this.ecosystem,
        name,
        rootDir,
        manifestFile: packageFile,
        entryPoints,
        sourceDirs,
        dependencies,
        isMonorepoRoot,
        confidence: 0.85,
      });

      if (hasLocalDeps) {
        for (const dep of pathDeps) {
          if (dep.targetPackageDir) {
            const resolvedDir = path.resolve(rootDir, dep.targetPackageDir);
            const depPackageFile = path.join(resolvedDir, 'Package.swift');
            if (fs.existsSync(depPackageFile)) {
              let depContent: string;
              try {
                depContent = fs.readFileSync(depPackageFile, 'utf-8');
              } catch {
                continue;
              }

              const depName = extractPackageName(depContent) || path.basename(resolvedDir);
              const depTargets = extractTargets(depContent);
              const depProducts = extractProducts(depContent);

              const depEntryPoints: string[] = [];
              for (const product of depProducts) {
                if (product.kind === 'executable') {
                  depEntryPoints.push(`Sources/${product.name}/main.swift`);
                }
              }

              manifests.push({
                ecosystem: this.ecosystem,
                name: depName,
                rootDir: resolvedDir,
                manifestFile: depPackageFile,
                entryPoints: depEntryPoints.length > 0 ? depEntryPoints : ['Sources'],
                sourceDirs: depTargets.length > 0
                  ? depTargets.filter(t => t.kind !== 'testTarget').map(t => `Sources/${t.name}`)
                  : ['Sources'],
                dependencies: [],
                isMonorepoRoot: false,
                confidence: 0.85,
              });
            }
          }
        }
      }
    }

    return manifests;
  }
}
