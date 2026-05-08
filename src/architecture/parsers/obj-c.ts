import * as fs from 'fs';
import * as path from 'path';
import type { PackageManifest, PackageDependency, PackageEcosystem } from '../types';
import type { PackageParser } from './index';
import { SwiftParser } from './swift';

export class ObjCParser implements PackageParser {
  ecosystem: PackageEcosystem = 'cocoapods';
  manifestFilenames = ['Podfile', 'Cartfile', 'Package.swift'];

  detectAndParse(projectRoot: string): PackageManifest[] {
    const packages: PackageManifest[] = [];
    const hasPodfile = fs.existsSync(path.join(projectRoot, 'Podfile'));
    const hasCartfile = fs.existsSync(path.join(projectRoot, 'Cartfile'));
    const hasPackageSwift = fs.existsSync(path.join(projectRoot, 'Package.swift'));

    if (hasPodfile) {
      packages.push(...this.parsePodfile(projectRoot));
    }

    if (hasCartfile) {
      packages.push(...this.parseCartfile(projectRoot));
    }

    if (hasPackageSwift) {
      const swiftParser = new SwiftParser();
      packages.push(...swiftParser.detectAndParse(projectRoot));
    }

    return packages;
  }

  private parsePodfile(projectRoot: string): PackageManifest[] {
    const podfilePath = path.join(projectRoot, 'Podfile');
    const content = fs.readFileSync(podfilePath, 'utf-8');

    const targets = this.extractPodTargets(content);
    const pods = this.extractPods(content);

    const deps: PackageDependency[] = pods.map((pod) => ({
      name: pod.name,
      versionConstraint: pod.version,
      isInternal: false,
      kind: 'runtime' as const,
    }));

    const packages: PackageManifest[] = [];

    if (targets.length > 0) {
      for (const target of targets) {
        packages.push({
          ecosystem: 'cocoapods',
          name: target,
          rootDir: '.',
          manifestFile: 'Podfile',
          entryPoints: [],
          sourceDirs: ['.'],
          dependencies: deps,
          isMonorepoRoot: target === targets[0],
          monorepoTool: targets.length > 1 ? 'cocoapods' : undefined,
          confidence: 0.75,
        });
      }
    } else {
      packages.push({
        ecosystem: 'cocoapods',
        name: path.basename(projectRoot),
        rootDir: '.',
        manifestFile: 'Podfile',
        entryPoints: [],
        sourceDirs: ['.'],
        dependencies: deps,
        isMonorepoRoot: false,
        confidence: 0.75,
      });
    }

    return packages;
  }

  private extractPodTargets(content: string): string[] {
    const targets: string[] = [];
    const regex = /target\s+'([^']+)'\s+do/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val !== undefined) targets.push(val);
    }
    return targets;
  }

  private extractPods(content: string): Array<{ name: string; version: string | undefined }> {
    const pods: Array<{ name: string; version: string | undefined }> = [];
    const regex = /pod\s+'([^']+)'(?:\s*,\s*'([^']+)')?/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      pods.push({ name: match[1] ?? '', version: match[2] });
    }
    return pods;
  }

  private parseCartfile(projectRoot: string): PackageManifest[] {
    const cartfilePath = path.join(projectRoot, 'Cartfile');
    const content = fs.readFileSync(cartfilePath, 'utf-8');

    const deps = this.extractCarthageDeps(content);

    return [
      {
        ecosystem: 'cocoapods',
        name: path.basename(projectRoot),
        rootDir: '.',
        manifestFile: 'Cartfile',
        entryPoints: [],
        sourceDirs: ['.'],
        dependencies: deps,
        isMonorepoRoot: false,
        confidence: 0.80,
      },
    ];
  }

  private extractCarthageDeps(content: string): PackageDependency[] {
    const deps: PackageDependency[] = [];

    const githubRegex = /github\s+"([^"]+)"(?:\s+([^\s]+))?/g;
    let match: RegExpExecArray | null;
    while ((match = githubRegex.exec(content)) !== null) {
      deps.push({
        name: match[1] ?? '',
        versionConstraint: match[2],
        isInternal: false,
        kind: 'runtime',
      });
    }

    const binaryRegex = /binary\s+"([^"]+)"(?:\s+([^\s]+))?/g;
    while ((match = binaryRegex.exec(content)) !== null) {
      deps.push({
        name: match[1] ?? '',
        versionConstraint: match[2],
        isInternal: false,
        kind: 'runtime',
      });
    }

    return deps;
  }
}
