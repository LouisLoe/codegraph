/**
 * Group Detector - Functional domain grouping detector for architecture components
 *
 * Uses multiple strategies to classify components into functional/capability domains:
 * 1. Directory naming heuristics (highest confidence)
 * 2. Framework detection
 * 3. Dependency topology clustering
 * 4. Entry-export relationships
 * 5. Comment hints (lowest confidence)
 */

import * as path from 'path';
import {
  GroupKind,
  ArchitectureGroup,
  DEFAULT_DIRECTORY_PATTERNS,
  DEFAULT_FRAMEWORK_PATTERNS,
} from './model';
import type { FrameworkInfo } from './types';
import type { ArchitectureContext } from './context';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ComponentInfo {
  id: string;
  path: string;
  role: string;
}

interface GroupCandidate {
  kind: GroupKind;
  confidence: number;
  source: string;
  labelHint?: string;
}

interface ComponentAssignment {
  componentId: string;
  kind: GroupKind;
  confidence: number;
  label: string;
  source: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ENTRY_FILE_PATTERNS = [
  /^index\./,
  /^lib\./,
  /^main\./,
  /^mod\./,
  /^cli\./,
  /^api\./,
  /^server\./,
];

const COMMENT_HINT_PATTERNS = [
  // Phase / Module hints
  /(?:phase|module|stage|section)\s*(?:\d+)?\s*[:\-]\s*(.+)/i,
  // Domain hints
  /(?:domain|engine|service|component)\s*[:\-]\s*(.+)/i,
  // Grouping hints like "// Group: Entry Point"
  /(?:group|category)\s*[:\-]\s*(.+)/i,
];

const TOPOLOGY_DEPENDENCY_THRESHOLD = 3;

// ---------------------------------------------------------------------------
// Utility Functions
// ---------------------------------------------------------------------------

function getDirSegments(componentPath: string): string[] {
  const normalized = componentPath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  return parts;
}

function getLastDirName(componentPath: string): string {
  const normalized = componentPath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) return '';

  const last = parts[parts.length - 1]!;
  // If the last segment looks like a file, return its parent directory
  if (last.includes('.')) {
    return parts.length > 1 ? parts[parts.length - 2]! : '';
  }
  return last;
}

function kindToLabel(kind: GroupKind): string {
  switch (kind) {
    case 'entry': return 'Entry / Interface';
    case 'interface': return 'Interface / Contracts';
    case 'domain': return 'Domain Logic';
    case 'feature': return 'Feature';
    case 'policy': return 'Safety / Policy';
    case 'analysis': return 'Analysis / Rules';
    case 'storage': return 'Storage / Data';
    case 'foundation': return 'Foundation / Infrastructure';
    case 'external': return 'External Dependencies';
    case 'unknown': return 'Unclassified';
    default:
      return (kind as string).charAt(0).toUpperCase() + (kind as string).slice(1);
  }
}

function isEntryFile(fileName: string): boolean {
  return ENTRY_FILE_PATTERNS.some((re) => re.test(fileName));
}

// ---------------------------------------------------------------------------
// Core Class
// ---------------------------------------------------------------------------

export class GroupDetector {
  /**
   * Main entry point: detect functional domain groups from components.
   */
  detectGroups(
    components: ComponentInfo[],
    frameworks: FrameworkInfo[],
    context: ArchitectureContext
  ): ArchitectureGroup[] {
    if (components.length === 0) {
      return [];
    }

    // Step 1: Gather candidates from each strategy
    const candidatesMap = new Map<string, GroupCandidate[]>();
    for (const comp of components) {
      candidatesMap.set(comp.id, []);
    }

    // Strategy 1: Directory naming (confidence = 1.0)
    this.applyDirectoryNamingStrategy(components, candidatesMap);

    // Strategy 1b: Component/file naming (confidence = 0.85)
    this.applyComponentNameStrategy(components, candidatesMap);

    // Strategy 2: Framework detection (confidence = 0.9)
    this.applyFrameworkStrategy(components, frameworks, candidatesMap);

    // Strategy 3: Dependency topology clustering (confidence = 0.7)
    this.applyTopologyStrategy(components, candidatesMap, context);

    // Strategy 4: Entry-export relationships (confidence = 0.75)
    this.applyEntryExportStrategy(components, candidatesMap, context);

    // Strategy 5: Comment hints (confidence = 0.5)
    this.applyCommentHintStrategy(components, candidatesMap, context);

    // Step 2: Resolve best candidate per component
    const assignments = this.resolveAssignments(components, candidatesMap);

    // Step 3: Build ArchitectureGroup[] from assignments
    const groups = this.buildGroups(assignments);

    return groups;
  }

  // -------------------------------------------------------------------------
  // Strategy 1: Directory Naming Heuristics
  // -------------------------------------------------------------------------

  private applyDirectoryNamingStrategy(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>
  ): void {
    for (const comp of components) {
      const segments = getDirSegments(comp.path);
      for (const seg of segments) {
        const kind = DEFAULT_DIRECTORY_PATTERNS.get(seg.toLowerCase());
        if (kind) {
          candidatesMap.get(comp.id)!.push({
            kind,
            confidence: 1.0,
            source: 'directory_naming',
            labelHint: seg,
          });
          break; // first match wins within this strategy
        }
      }
    }
  }

  private applyComponentNameStrategy(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>
  ): void {
    for (const comp of components) {
      if (candidatesMap.get(comp.id)!.length > 0) continue;

      const name = `${comp.id} ${comp.path}`.toLowerCase();
      const candidate = this.inferComponentNameCandidate(name);
      if (!candidate) continue;

      candidatesMap.get(comp.id)!.push({
        ...candidate,
        confidence: 0.85,
        source: 'component_naming',
      });
    }
  }

  private inferComponentNameCandidate(name: string): Omit<GroupCandidate, 'confidence' | 'source'> | undefined {
    if (/d2|render|generator/.test(name)) {
      return { kind: 'interface', labelHint: 'Rendering' };
    }
    if (/flow|sequence/.test(name)) {
      return { kind: 'analysis', labelHint: 'Flow Analysis' };
    }
    if (/group/.test(name)) {
      return { kind: 'analysis', labelHint: 'Capability Grouping' };
    }
    if (/symbol/.test(name)) {
      return { kind: 'analysis', labelHint: 'Symbol Selection' };
    }
    if (/model|context|structure|builder/.test(name)) {
      return { kind: 'domain', labelHint: 'Architecture Model' };
    }
    if (/detect|parser|type/.test(name)) {
      return { kind: 'foundation', labelHint: 'Project Detection' };
    }
    return undefined;
  }

  // -------------------------------------------------------------------------
  // Strategy 2: Framework Detection
  // -------------------------------------------------------------------------

  private applyFrameworkStrategy(
    components: ComponentInfo[],
    frameworks: FrameworkInfo[],
    candidatesMap: Map<string, GroupCandidate[]>
  ): void {
    for (const fw of frameworks) {
      const kind = DEFAULT_FRAMEWORK_PATTERNS.get(fw.name.toLowerCase());
      if (!kind) continue;

      // Map framework evidence paths to components
      for (const evidencePath of fw.evidence) {
        const normalizedEvidence = evidencePath.replace(/\\/g, '/');
        for (const comp of components) {
          const normalizedComp = comp.path.replace(/\\/g, '/');
          if (
            normalizedEvidence.startsWith(normalizedComp) ||
            normalizedComp.startsWith(normalizedEvidence)
          ) {
            candidatesMap.get(comp.id)!.push({
              kind,
              confidence: 0.9,
              source: `framework_${fw.name}`,
            });
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Strategy 3: Dependency Topology Clustering
  // -------------------------------------------------------------------------

  private applyTopologyStrategy(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>,
    context: ArchitectureContext
  ): void {
    // Build component -> files mapping
    const componentFiles = new Map<string, string[]>();
    const allFiles = context.getAllFilePaths();

    for (const comp of components) {
      const normalizedComp = comp.path.replace(/\\/g, '/');
      const files = allFiles.filter((f) => {
        const nf = f.replace(/\\/g, '/');
        return (
          nf.startsWith(normalizedComp + '/') ||
          nf === normalizedComp
        );
      });
      componentFiles.set(comp.id, files);
    }

    // Compute pairwise dependency density
    const densityMatrix = new Map<string, Map<string, number>>();
    for (const compA of components) {
      const filesA = componentFiles.get(compA.id) ?? [];
      const row = new Map<string, number>();
      for (const compB of components) {
        if (compA.id === compB.id) continue;
        const filesB = componentFiles.get(compB.id) ?? [];
        let count = 0;
        for (const fileA of filesA) {
          try {
            const deps = context.getFileDependencies(fileA);
            for (const dep of deps) {
              const nd = dep.replace(/\\/g, '/');
              if (
                filesB.some(
                  (fb) =>
                    nd.startsWith(fb.replace(/\\/g, '/')) ||
                    fb.replace(/\\/g, '/') === nd
                )
              ) {
                count++;
              }
            }
          } catch {
            // ignore errors from missing files
          }
        }
        row.set(compB.id, count);
      }
      densityMatrix.set(compA.id, row);
    }

    // For unassigned components, try to merge with strongly connected neighbors
    for (const comp of components) {
      const existing = candidatesMap.get(comp.id)!;
      const hasAssignment = existing.length > 0;
      if (hasAssignment) continue;

      const row = densityMatrix.get(comp.id);
      if (!row) continue;

      let bestNeighbor: string | null = null;
      let bestDensity = 0;
      for (const [neighborId, density] of row.entries()) {
        if (density > bestDensity) {
          bestDensity = density;
          bestNeighbor = neighborId;
        }
      }

      if (bestNeighbor && bestDensity >= TOPOLOGY_DEPENDENCY_THRESHOLD) {
        // Adopt the neighbor's kind if it has one, otherwise default to 'unknown'
        const neighborCandidates = candidatesMap.get(bestNeighbor) ?? [];
        const neighborKind =
          neighborCandidates.length > 0
            ? neighborCandidates[0]!.kind
            : 'unknown';

        candidatesMap.get(comp.id)!.push({
          kind: neighborKind,
          confidence: 0.7,
          source: 'topology_clustering',
          labelHint: `clustered_with_${bestNeighbor}`,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Strategy 4: Entry-Export Relationships
  // -------------------------------------------------------------------------

  private applyEntryExportStrategy(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>,
    context: ArchitectureContext
  ): void {
    // Find entry files per component
    const entryFilesMap = new Map<string, string[]>();
    const allFiles = context.getAllFilePaths();

    for (const comp of components) {
      const normalizedComp = comp.path.replace(/\\/g, '/');
      const entryFiles = allFiles.filter((f) => {
        const nf = f.replace(/\\/g, '/');
        const inComp =
          nf.startsWith(normalizedComp + '/') || nf === normalizedComp;
        if (!inComp) return false;
        const fileName = path.basename(nf);
        return isEntryFile(fileName);
      });
      entryFilesMap.set(comp.id, entryFiles);
    }

    // Analyze what each entry file imports / exports, then cluster components
    // that share the same imported modules.
    const importSignatureMap = new Map<string, string[]>(); // componentId -> imported module dirs

    for (const comp of components) {
      const entryFiles = entryFilesMap.get(comp.id) ?? [];
      const importedDirs = new Set<string>();
      for (const ef of entryFiles) {
        try {
          const imported = context.getImportedSymbols(ef);
          for (const sym of imported) {
            // Extract directory hint from qualified name or file path
            const qn = sym.qualifiedName || '';
            const parts = qn.split(/[./]/).filter(Boolean);
            if (parts.length >= 2) {
              importedDirs.add(parts[parts.length - 2]!);
            }
          }
        } catch {
          // ignore
        }
      }
      importSignatureMap.set(comp.id, Array.from(importedDirs));
    }

    // Pairwise Jaccard similarity of import signatures
    for (const compA of components) {
      const existingA = candidatesMap.get(compA.id)!;
      if (existingA.length > 0) continue;

      const sigA = new Set(importSignatureMap.get(compA.id) ?? []);
      if (sigA.size === 0) continue;

      let bestMatch: string | null = null;
      let bestSim = 0;
      for (const compB of components) {
        if (compA.id === compB.id) continue;
        const sigB = new Set(importSignatureMap.get(compB.id) ?? []);
        if (sigB.size === 0) continue;

        const intersection = new Set([...sigA].filter((x) => sigB.has(x)));
        const union = new Set([...sigA, ...sigB]);
        const sim = intersection.size / union.size;
        if (sim > bestSim) {
          bestSim = sim;
          bestMatch = compB.id;
        }
      }

      if (bestMatch && bestSim >= 0.5) {
        const neighborCandidates = candidatesMap.get(bestMatch) ?? [];
        const neighborKind =
          neighborCandidates.length > 0
            ? neighborCandidates[0]!.kind
            : 'unknown';

        candidatesMap.get(compA.id)!.push({
          kind: neighborKind,
          confidence: 0.75,
          source: 'entry_export_relation',
          labelHint: `shared_imports_with_${bestMatch}`,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Strategy 5: Comment Hints
  // -------------------------------------------------------------------------

  private applyCommentHintStrategy(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>,
    context: ArchitectureContext
  ): void {
    // We cannot access raw file contents through ArchitectureContext,
    // but we can infer hints from node names / qualified names and exported
    // symbol names which sometimes embed hint tokens (e.g. "Phase6_RuleEngine").
    // As a pragmatic fallback, scan node names for domain keywords.
    const allNodes = context.getAllNodes();

    for (const comp of components) {
      const existing = candidatesMap.get(comp.id)!;
      if (existing.length > 0) continue;

      const normalizedComp = comp.path.replace(/\\/g, '/');
      const compNodes = allNodes.filter((n) => {
        const nf = (n.filePath || '').replace(/\\/g, '/');
        return (
          nf.startsWith(normalizedComp + '/') || nf === normalizedComp
        );
      });

      let hintLabel: string | undefined;
      let hintKind: GroupKind | undefined;

      for (const node of compNodes) {
        const qn = node.qualifiedName || node.name || '';
        // Search for comment-like hints embedded in identifiers
        for (const pattern of COMMENT_HINT_PATTERNS) {
          const m = qn.match(pattern);
          if (m && m[1]) {
            hintLabel = m[1].trim();
            // Derive kind from label keywords
            hintKind = this.inferKindFromLabel(hintLabel);
            break;
          }
        }
        if (hintLabel) break;
      }

      if (hintKind) {
        candidatesMap.get(comp.id)!.push({
          kind: hintKind,
          confidence: 0.5,
          source: 'comment_hint',
          labelHint: hintLabel,
        });
      }
    }
  }

  private inferKindFromLabel(label: string): GroupKind | undefined {
    const lower = label.toLowerCase();
    if (/cli|api|route|handler|entry|interface|server/.test(lower)) return 'entry';
    if (/storage|db|persist|cache|repository/.test(lower)) return 'storage';
    if (/rule|policy|safety|security|validation|auth|permission/.test(lower)) return 'policy';
    if (/analyze|lint|audit|check/.test(lower)) return 'analysis';
    if (/domain|logic|engine|service|feature/.test(lower)) return 'domain';
    if (/config|util|helper|common|shared|infra|foundation|core/.test(lower)) return 'foundation';
    if (/schema|type|contract|protocol|dto/.test(lower)) return 'interface';
    if (/external|third|vendor/.test(lower)) return 'external';
    return undefined;
  }

  // -------------------------------------------------------------------------
  // Assignment Resolution
  // -------------------------------------------------------------------------

  private resolveAssignments(
    components: ComponentInfo[],
    candidatesMap: Map<string, GroupCandidate[]>
  ): ComponentAssignment[] {
    const assignments: ComponentAssignment[] = [];

    for (const comp of components) {
      const candidates = candidatesMap.get(comp.id) ?? [];
      let best: GroupCandidate | undefined;

      if (candidates.length > 0) {
        // Pick candidate with highest confidence; tie-break by source priority order
        const sourcePriority = [
          'directory_naming',
          'framework_',
          'topology_clustering',
          'entry_export_relation',
          'comment_hint',
        ];
        best = candidates.reduce((acc, cur) => {
          if (cur.confidence > acc.confidence) return cur;
          if (cur.confidence === acc.confidence) {
            const accPrio = sourcePriority.findIndex((p) => acc.source.startsWith(p));
            const curPrio = sourcePriority.findIndex((p) => cur.source.startsWith(p));
            return curPrio < accPrio ? cur : acc;
          }
          return acc;
        });
      }

      const kind: GroupKind = best?.kind ?? 'unknown';
      const confidence: number = best?.confidence ?? 0.3;
      const label = this.generateLabel(comp, kind, best);

      assignments.push({
        componentId: comp.id,
        kind,
        confidence,
        label,
        source: best?.source ?? 'default',
      });
    }

    return assignments;
  }

  private generateLabel(
    comp: ComponentInfo,
    kind: GroupKind,
    best?: GroupCandidate
  ): string {
    if (best?.labelHint) {
      return best.labelHint;
    }

    const dirName = getLastDirName(comp.path);
    if (dirName) {
      return dirName;
    }

    return kindToLabel(kind);
  }

  // -------------------------------------------------------------------------
  // Group Building
  // -------------------------------------------------------------------------

  private buildGroups(assignments: ComponentAssignment[]): ArchitectureGroup[] {
    // Group by kind first
    const kindMap = new Map<GroupKind, ComponentAssignment[]>();
    for (const a of assignments) {
      const list = kindMap.get(a.kind) ?? [];
      list.push(a);
      kindMap.set(a.kind, list);
    }

    const groups: ArchitectureGroup[] = [];
    const kindCounters = new Map<GroupKind, number>();

    for (const [kind, members] of kindMap.entries()) {
      // Subdivide if labels differ significantly to avoid over-aggregation
      const labelMap = new Map<string, ComponentAssignment[]>();
      for (const m of members) {
        const key = m.label.toLowerCase().replace(/\s+/g, '_');
        const list = labelMap.get(key) ?? [];
        list.push(m);
        labelMap.set(key, list);
      }

      for (const [_labelKey, subMembers] of labelMap.entries()) {
        const count = (kindCounters.get(kind) ?? 0) + 1;
        kindCounters.set(kind, count);

        // Generate group ID
        let groupId: string;
        if (subMembers.length === 1) {
          const solo = subMembers[0]!;
          const dirHint = getLastDirName(solo.componentId).replace(/[^a-zA-Z0-9_]/g, '_');
          groupId = dirHint ? `${kind}_${dirHint}` : `${kind}_${count}`;
        } else {
          groupId = `${kind}_${count}`;
        }

        // Compute overall confidence as weighted average
        const totalConf = subMembers.reduce((s, m) => s + m.confidence, 0);
        const avgConf = totalConf / subMembers.length;

        // Determine label: prefer the common label if >1 member, otherwise derived
        let label: string;
        const labels = [...new Set(subMembers.map((m) => m.label))];
        if (labels.length === 1) {
          label = labels[0]!;
        } else {
          // Use the most frequent label, or fallback to kind label
          const freq = new Map<string, number>();
          for (const m of subMembers) {
            freq.set(m.label, (freq.get(m.label) ?? 0) + 1);
          }
          const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
          label = top ? top[0] : kindToLabel(kind);
        }

        groups.push({
          id: groupId,
          label,
          kind,
          componentIds: subMembers.map((m) => m.componentId),
          confidence: Math.round(avgConf * 100) / 100,
        });
      }
    }

    // Sort for determinism
    groups.sort((a, b) => a.id.localeCompare(b.id));
    return groups;
  }
}
