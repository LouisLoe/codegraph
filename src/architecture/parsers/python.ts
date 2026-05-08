import * as fs from 'fs';
import * as path from 'path';
import * as TOML from 'smol-toml';
import type { PackageManifest, PackageDependency } from '../types';
import type { PackageParser } from './index';

export class PythonParser implements PackageParser {
  ecosystem = 'pypi' as const;
  manifestFilenames = ['pyproject.toml'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const manifests: PackageManifest[] = [];
    const pyprojectFiles = this.findPyprojectFiles(projectRoot);

    if (pyprojectFiles.length > 0) {
      for (const pyprojectFile of pyprojectFiles) {
        try {
          const manifest = this.parsePyprojectToml(pyprojectFile, projectRoot);
          if (manifest) {
            manifests.push(manifest);
          }
        } catch {
          continue;
        }
      }
    } else {
      const setupPyManifest = this.fallbackSetupPy(projectRoot);
      if (setupPyManifest) {
        manifests.push(setupPyManifest);
      }
    }

    return manifests;
  }

  private findPyprojectFiles(projectRoot: string): string[] {
    const results: string[] = [];
    const queue: string[] = [projectRoot];
    const excludeDirs = new Set(['.venv', 'venv', 'site-packages', '__pycache__']);

    while (queue.length > 0) {
      const dir = queue.shift()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (excludeDirs.has(entry.name)) continue;
        if (entry.name.startsWith('.') && entry.name !== '.venv') continue;

        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          queue.push(fullPath);
        } else if (entry.name === 'pyproject.toml') {
          results.push(fullPath);
        }
      }
    }

    return results;
  }

  private parsePyprojectToml(pyprojectFile: string, _projectRoot: string): PackageManifest | null {
    const content = fs.readFileSync(pyprojectFile, 'utf-8');
    const data = TOML.parse(content);
    const rootDir = path.dirname(pyprojectFile);

    const project = data.project as Record<string, unknown> | undefined;

    const name = (project?.name as string) || '';
    const version = (project?.version as string) || undefined;

    const entryPoints = this.extractEntryPoints(project);
    const sourceDirs = this.inferSourceDirs(data, rootDir);

    const dependencies: PackageDependency[] = [];

    if (project?.dependencies && Array.isArray(project.dependencies)) {
      for (const dep of project.dependencies) {
        if (typeof dep === 'string') {
          const parsed = this.parsePep508Dep(dep, 'runtime');
          dependencies.push(parsed);
        }
      }
    }

    const optionalDeps = project?.['optional-dependencies'] as Record<string, string[]> | undefined;
    if (optionalDeps) {
      for (const [, deps] of Object.entries(optionalDeps)) {
        if (Array.isArray(deps)) {
          for (const dep of deps) {
            if (typeof dep === 'string') {
              const parsed = this.parsePep508Dep(dep, 'dev');
              dependencies.push(parsed);
            }
          }
        }
      }
    }

    const isMonorepoRoot = this.isMonorepo(rootDir);
    const monorepoTool = this.detectMonorepoTool(rootDir);

    const confidence = name ? 0.95 : 0.6;

    return {
      ecosystem: 'pypi',
      name: name || path.basename(rootDir),
      version,
      rootDir,
      manifestFile: pyprojectFile,
      entryPoints,
      sourceDirs,
      dependencies,
      isMonorepoRoot,
      monorepoTool,
      confidence,
    };
  }

  private extractEntryPoints(project: Record<string, unknown> | undefined): string[] {
    const entryPoints: string[] = [];
    if (!project) return entryPoints;

    const scripts = project.scripts as Record<string, string> | undefined;
    if (scripts) {
      for (const [, value] of Object.entries(scripts)) {
        if (typeof value === 'string') {
          const modulePath = value.split(':')[0];
          if (modulePath) {
            entryPoints.push(modulePath.replace(/\./g, '/'));
          }
        }
      }
    }

    return entryPoints;
  }

  private inferSourceDirs(data: Record<string, unknown>, rootDir: string): string[] {
    const tool = data.tool as Record<string, unknown> | undefined;
    const setuptools = tool?.setuptools as Record<string, unknown> | undefined;
    const packages = setuptools?.packages as Record<string, unknown> | undefined;
    const find = packages?.find as Record<string, unknown> | undefined;

    if (find?.where) {
      const where = find.where as string | string[];
      if (Array.isArray(where)) {
        return where;
      }
      return [where];
    }

    const dirs: string[] = [];
    const srcDir = path.join(rootDir, 'src');
    if (fs.existsSync(srcDir)) {
      dirs.push('src');
    }
    dirs.push('.');

    return dirs.length > 1 ? dirs : ['src', '.'];
  }

  private isMonorepo(rootDir: string): boolean {
    return fs.existsSync(path.join(rootDir, 'pants.toml'))
      || fs.existsSync(path.join(rootDir, 'WORKSPACE'))
      || fs.existsSync(path.join(rootDir, 'MODULE.bazel'));
  }

  private detectMonorepoTool(rootDir: string): string | undefined {
    if (fs.existsSync(path.join(rootDir, 'pants.toml'))) return 'pants';
    if (fs.existsSync(path.join(rootDir, 'WORKSPACE')) || fs.existsSync(path.join(rootDir, 'MODULE.bazel'))) return 'bazel';
    return undefined;
  }

  private parsePep508Dep(dep: string, kind: 'runtime' | 'dev'): PackageDependency {
    const match = dep.match(/^([A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?)(.*)/);
    if (!match) {
      return { name: dep, isInternal: false, kind };
    }

    const name = match[1] ?? dep;
    const versionConstraint = match[3] ? match[3].trim() : undefined;

    return {
      name,
      versionConstraint,
      isInternal: false,
      kind,
    };
  }

  private fallbackSetupPy(projectRoot: string): PackageManifest | null {
    const setupPyPath = path.join(projectRoot, 'setup.py');
    if (!fs.existsSync(setupPyPath)) return null;

    try {
      const content = fs.readFileSync(setupPyPath, 'utf-8');

      const nameMatch = content.match(/name\s*=\s*['"]([^'"]+)['"]/);
      const name = nameMatch?.[1] || '';

      const versionMatch = content.match(/version\s*=\s*['"]([^'"]+)['"]/);
      const version = versionMatch?.[1] || undefined;

      const dependencies: PackageDependency[] = [];
      const requiresMatch = content.match(/install_requires\s*=\s*\[([\s\S]*?)\]/);
      if (requiresMatch && requiresMatch[1]) {
        const depsContent = requiresMatch[1];
        const depRegex = /['"]([^'"]+)['"]/g;
        let depMatch: RegExpExecArray | null;
        while ((depMatch = depRegex.exec(depsContent)) !== null) {
          const parsed = this.parsePep508Dep(depMatch[1] ?? '', 'runtime');
          dependencies.push(parsed);
        }
      }

      const confidence = name ? 0.95 : 0.6;

      return {
        ecosystem: 'pypi',
        name: name || path.basename(projectRoot),
        version,
        rootDir: projectRoot,
        manifestFile: setupPyPath,
        entryPoints: [],
        sourceDirs: ['src', '.'],
        dependencies,
        isMonorepoRoot: this.isMonorepo(projectRoot),
        monorepoTool: this.detectMonorepoTool(projectRoot),
        confidence,
      };
    } catch {
      return null;
    }
  }
}
