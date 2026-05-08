import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageEcosystem } from '../types';
import type { PackageParser } from './index';

export class KotlinParser implements PackageParser {
  ecosystem: PackageEcosystem = 'gradle';
  manifestFilenames = ['settings.gradle.kts', 'settings.gradle'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const settingsFile = this.findSettingsFile(projectRoot);
    if (!settingsFile) return [];

    const content = fs.readFileSync(settingsFile, 'utf-8');
    const includes = this.extractIncludes(content);
    const rootProjectName = this.extractRootProjectName(content);

    const packages: PackageManifest[] = [];

    const rootPkg: PackageManifest = {
      ecosystem: 'gradle',
      name: rootProjectName || path.basename(projectRoot),
      rootDir: '.',
      manifestFile: path.relative(projectRoot, settingsFile),
      entryPoints: [],
      sourceDirs: ['src/main/kotlin', 'src'],
      dependencies: [],
      isMonorepoRoot: includes.length > 0,
      monorepoTool: includes.length > 0 ? 'gradle' : undefined,
      confidence: includes.length > 0 ? 0.85 : 0.6,
    };

    for (const inc of includes) {
      const dir = inc.replace(/^:/, '').replace(/:/g, '/');
      rootPkg.dependencies.push({
        name: inc,
        isInternal: true,
        targetPackageDir: dir,
        kind: 'runtime',
      });
    }

    packages.push(rootPkg);

    for (const inc of includes) {
      const dir = inc.replace(/^:/, '').replace(/:/g, '/');
      const subPkg: PackageManifest = {
        ecosystem: 'gradle',
        name: inc,
        rootDir: dir,
        manifestFile: path.join(dir, 'build.gradle.kts'),
        entryPoints: [],
        sourceDirs: [path.join(dir, 'src/main/kotlin'), path.join(dir, 'src')],
        dependencies: [],
        isMonorepoRoot: false,
        confidence: 0.85,
      };
      packages.push(subPkg);
    }

    return packages;
  }

  private findSettingsFile(projectRoot: string): string | null {
    for (const name of this.manifestFilenames) {
      const candidate = path.join(projectRoot, name);
      if (fs.existsSync(candidate)) return candidate;
    }

    const entries = fs.readdirSync(projectRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      for (const name of this.manifestFilenames) {
        const candidate = path.join(projectRoot, entry.name, name);
        if (fs.existsSync(candidate)) return candidate;
      }
    }

    return null;
  }

  private extractIncludes(content: string): string[] {
    const includes: string[] = [];
    const regex = /include\s*\(\s*"([^"]+)"/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      if (match[1] !== undefined) includes.push(match[1]);
    }
    return includes;
  }

  private extractRootProjectName(content: string): string | null {
    const match = content.match(/rootProject\.name\s*=\s*"([^"]+)"/);
    return match?.[1] ?? null;
  }
}
