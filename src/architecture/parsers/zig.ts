import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageDependency, PackageEcosystem } from '../types';
import type { PackageParser } from './index';

function parseZon(content: string): Record<string, unknown> {
  try {
    let json = content.trim();

    if (json.startsWith('.{')) {
      json = json.slice(1);
    }

    if (json.startsWith('{')) {
      json = json.slice(1);
    }

    if (json.endsWith('}')) {
      json = json.slice(0, -1);
    }

    json = json.replace(/\.([a-zA-Z_][a-zA-Z0-9_]*)\s*=/g, '"$1":');

    json = '{' + json + '}';

    json = json.replace(/,(\s*[}\]])/g, '$1');

    return JSON.parse(json);
  } catch {
    return {};
  }
}

interface ZonDependency {
  url?: string;
  hash?: string;
  path?: string;
}

interface ZonManifest {
  name?: string;
  version?: string;
  dependencies?: Record<string, ZonDependency>;
  paths?: string[];
}

export class ZigParser implements PackageParser {
  ecosystem: PackageEcosystem = 'zig';
  manifestFilenames: string[] = ['build.zig.zon'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const manifests: PackageManifest[] = [];

    const findZonFiles = (dir: string): string[] => {
      const results: string[] = [];
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return results;
      }

      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (entry.name === '.zig-cache' || entry.name === 'zig-out' || entry.name === '.git') {
            continue;
          }
          results.push(...findZonFiles(path.join(dir, entry.name)));
        } else if (entry.name === 'build.zig.zon') {
          results.push(path.join(dir, entry.name));
        }
      }

      return results;
    };

    const zonFiles = findZonFiles(projectRoot);

    for (const zonFile of zonFiles) {
      let content: string;
      try {
        content = fs.readFileSync(zonFile, 'utf-8');
      } catch {
        continue;
      }

      const parsed = parseZon(content) as unknown as ZonManifest;
      const rootDir = path.dirname(zonFile);

      const dependencies: PackageDependency[] = [];
      let hasPathDeps = false;

      if (parsed.dependencies && typeof parsed.dependencies === 'object') {
        for (const [depName, depValue] of Object.entries(parsed.dependencies)) {
          if (!depValue || typeof depValue !== 'object') {
            continue;
          }

          const dep = depValue as ZonDependency;
          const isInternal = 'path' in dep && dep.path !== undefined;

          if (isInternal) {
            hasPathDeps = true;
          }

          dependencies.push({
            name: depName,
            versionConstraint: dep.url ? undefined : undefined,
            isInternal,
            targetPackageDir: isInternal && dep.path
              ? path.resolve(rootDir, dep.path)
              : undefined,
            kind: 'runtime',
          });
        }
      }

      const sourceDirs = Array.isArray(parsed.paths) && parsed.paths.length > 0
        ? (parsed.paths as string[]).filter(p => !p.endsWith('.zig'))
        : ['src'];

      const entryPoints = ['src/main.zig'];

      const confidence = parsed.name ? 0.90 : 0.6;

      manifests.push({
        ecosystem: this.ecosystem,
        name: parsed.name || path.basename(rootDir),
        version: parsed.version,
        rootDir,
        manifestFile: zonFile,
        entryPoints,
        sourceDirs,
        dependencies,
        isMonorepoRoot: false,
        confidence,
      });

      if (hasPathDeps) {
        for (const dep of dependencies) {
          if (dep.isInternal && dep.targetPackageDir) {
            const depZonFile = path.join(dep.targetPackageDir, 'build.zig.zon');
            if (fs.existsSync(depZonFile)) {
              let depContent: string;
              try {
                depContent = fs.readFileSync(depZonFile, 'utf-8');
              } catch {
                continue;
              }

              const depParsed = parseZon(depContent) as unknown as ZonManifest;

              manifests.push({
                ecosystem: this.ecosystem,
                name: depParsed.name || dep.name,
                version: depParsed.version,
                rootDir: dep.targetPackageDir,
                manifestFile: depZonFile,
                entryPoints: ['src/main.zig'],
                sourceDirs: Array.isArray(depParsed.paths) && depParsed.paths.length > 0
                  ? (depParsed.paths as string[]).filter(p => !p.endsWith('.zig'))
                  : ['src'],
                dependencies: [],
                isMonorepoRoot: false,
                confidence: depParsed.name ? 0.90 : 0.6,
              });
            }
          }
        }
      }
    }

    return manifests;
  }
}
