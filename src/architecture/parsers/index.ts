import type { PackageManifest, PackageEcosystem } from '../types';

export interface PackageParser {
  ecosystem: PackageEcosystem;
  manifestFilenames: string[];
  detectAndParse(projectRoot: string): PackageManifest[];
}

import { CargoParser } from './rust';
import { NpmParser } from './npm';
import { PythonParser } from './python';
import { ZigParser } from './zig';
import { SwiftParser } from './swift';
import { KotlinParser } from './kotlin';
import { CppParser } from './cpp';
import { ObjCParser } from './obj-c';

export const PACKAGE_PARSERS: PackageParser[] = [
  new CargoParser(),
  new NpmParser(),
  new PythonParser(),
  new ZigParser(),
  new SwiftParser(),
  new KotlinParser(),
  new CppParser(),
  new ObjCParser(),
];
