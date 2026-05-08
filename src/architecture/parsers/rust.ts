import * as fs from 'fs';
import * as path from 'path';
import * as TOML from 'smol-toml';
import type { PackageManifest, PackageDependency } from '../types';
import type { PackageParser } from './index';

export class CargoParser implements PackageParser {
  ecosystem = 'cargo' as const;
  manifestFilenames = ['Cargo.toml'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const manifests: PackageManifest[] = [];
    const cargoFiles = this.findCargoFiles(projectRoot);

    for (const cargoFile of cargoFiles) {
      try {
        const manifest = this.parseCargoToml(cargoFile, projectRoot);
        if (manifest) {
          manifests.push(manifest);
        }
      } catch {
        continue;
      }
    }

    return manifests;
  }

  private findCargoFiles(projectRoot: string): string[] {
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
        if (entry.name === 'target') continue;
        if (entry.name.startsWith('.') && entry.name !== '.cargo') continue;

        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          queue.push(fullPath);
        } else if (entry.name === 'Cargo.toml') {
          results.push(fullPath);
        }
      }
    }

    return results;
  }

  private parseCargoToml(cargoFile: string, _projectRoot: string): PackageManifest | null {
    const content = fs.readFileSync(cargoFile, 'utf-8');
    const data = TOML.parse(content);
    const rootDir = path.dirname(cargoFile);

    const pkg = data.package as Record<string, unknown> | undefined;
    const workspace = data.workspace as Record<string, unknown> | undefined;
    const lib = data.lib as Record<string, unknown> | undefined;
    const bins = data.bin as Record<string, unknown>[] | undefined;

    const name = (pkg?.name as string) || '';
    const version = (pkg?.version as string) || undefined;

    const hasWorkspaceMembers = !!(workspace?.members);
    const isMonorepoRoot = hasWorkspaceMembers;
    const monorepoTool = isMonorepoRoot ? 'cargo' : undefined;

    const entryPoints: string[] = [];
    if (lib?.path) {
      entryPoints.push(lib.path as string);
    } else {
      const defaultLib = path.join(rootDir, 'src', 'lib.rs');
      if (fs.existsSync(defaultLib)) {
        entryPoints.push('src/lib.rs');
      }
    }

    if (bins && Array.isArray(bins)) {
      for (const bin of bins) {
        if (bin?.path) {
          entryPoints.push(bin.path as string);
        }
      }
    } else {
      const defaultMain = path.join(rootDir, 'src', 'main.rs');
      if (fs.existsSync(defaultMain)) {
        entryPoints.push('src/main.rs');
      }
    }

    const sourceDirs: string[] = [];
    if (lib?.path) {
      const libDir = path.dirname(lib.path as string);
      if (libDir && libDir !== '.') {
        sourceDirs.push(libDir);
      } else {
        sourceDirs.push('src');
      }
    } else {
      sourceDirs.push('src');
    }

    const dependencies: PackageDependency[] = [];

    const deps = data.dependencies as Record<string, unknown> | undefined;
    if (deps) {
      this.extractDeps(deps, 'runtime', rootDir, dependencies);
    }

    const devDeps = data['dev-dependencies'] as Record<string, unknown> | undefined;
    if (devDeps) {
      this.extractDeps(devDeps, 'dev', rootDir, dependencies);
    }

    const buildDeps = data['build-dependencies'] as Record<string, unknown> | undefined;
    if (buildDeps) {
      this.extractDeps(buildDeps, 'build', rootDir, dependencies);
    }

    const confidence = name ? 0.95 : 0.6;

    return {
      ecosystem: 'cargo',
      name: name || path.basename(rootDir),
      version,
      rootDir,
      manifestFile: cargoFile,
      entryPoints,
      sourceDirs,
      dependencies,
      isMonorepoRoot,
      monorepoTool,
      confidence,
    };
  }

  private extractDeps(
    deps: Record<string, unknown>,
    kind: 'runtime' | 'dev' | 'build',
    rootDir: string,
    result: PackageDependency[],
  ): void {
    for (const [depName, depValue] of Object.entries(deps)) {
      if (typeof depValue === 'string') {
        result.push({
          name: depName,
          versionConstraint: depValue,
          isInternal: false,
          kind,
        });
      } else if (typeof depValue === 'object' && depValue !== null) {
        const dep = depValue as Record<string, unknown>;
        const version = (dep.version as string) || undefined;
        const depPath = dep.path as string | undefined;
        const isInternal = !!depPath;

        result.push({
          name: depName,
          versionConstraint: version,
          isInternal,
          targetPackageDir: depPath
            ? path.resolve(rootDir, depPath)
            : undefined,
          kind,
        });
      }
    }
  }
}
