/**
 * Symbol Selector - Selects important symbols for architecture annotation
 *
 * Chooses 2-4 key symbols per component based on priority strategy:
 * 1. Entry points (main, handlers, routes)
 * 2. Exported APIs (public functions, classes, interfaces)
 * 3. High fan-in (>= threshold, many callers)
 * 4. High fan-out (>= threshold, coordinates many modules)
 * 5. Public types (structs, classes, interfaces)
 */

import type {
  ArchitectureComponent,
  ImportantSymbol,
  SymbolSelectionOptions,
  SymbolReason,
} from './model';
import type { ArchitectureContext, NodeInfo } from './context';

/** Entry point patterns for identifying handlers and entry functions */
const ENTRY_PATTERNS = [
  /^main$/,
  /^run$/,
  /^start$/,
  /^execute$/,
  /^handle$/,
  /^process$/,
  /^command$/,
  /^route$/,
  /^middleware$/,
  /^handler$/,
  /^.*Handler$/,
  /^.*Command$/,
  /^.*Route$/,
  /^.*Controller$/,
];

/** Kinds considered as type definitions */
const TYPE_KINDS = new Set([
  'class',
  'interface',
  'struct',
  'type',
  'enum',
  'type_alias',
]);

/** Kinds considered as exported API symbols */
const API_KINDS = new Set([
  'function',
  'method',
  'class',
  'interface',
  'struct',
  'type',
  'enum',
  'variable',
  'constant',
]);

/** Internal scored candidate for selection */
interface Candidate {
  node: NodeInfo;
  priority: number;
  reason: SymbolReason;
  fanIn: number;
  fanOut: number;
}

export class SymbolSelector {
  /**
   * Select important symbols for a single component
   */
  selectSymbols(
    component: ArchitectureComponent,
    context: ArchitectureContext,
    options?: SymbolSelectionOptions
  ): ImportantSymbol[] {
    const opts = this.normalizeOptions(options);

    if (opts.mode === 'none') {
      return [];
    }

    // Collect all nodes in this component (including subcomponents)
    const nodes = this.getComponentNodes(component, context);

    if (opts.mode === 'all') {
      return this.selectAllPublicSymbols(nodes, component.id, opts);
    }

    // mode === 'important': use priority strategy
    const candidates = this.scoreCandidates(nodes, component, context, opts);
    return this.pickTopCandidates(candidates, component.id, opts);
  }

  /**
   * Select important symbols for multiple components and merge them
   */
  selectAllSymbols(
    components: ArchitectureComponent[],
    context: ArchitectureContext,
    options?: SymbolSelectionOptions
  ): ImportantSymbol[] {
    const results: ImportantSymbol[] = [];
    for (const component of components) {
      const symbols = this.selectSymbols(component, context, options);
      results.push(...symbols);
    }
    return results;
  }

  // ========================================================================
  // Private Helpers
  // ========================================================================

  private normalizeOptions(
    options?: SymbolSelectionOptions
  ): Required<SymbolSelectionOptions> {
    return {
      mode: options?.mode ?? 'important',
      maxPerComponent: options?.maxPerComponent ?? 4,
      highFanInThreshold: options?.highFanInThreshold ?? 5,
      highFanOutThreshold: options?.highFanOutThreshold ?? 5,
    };
  }

  /**
   * Gather all nodes belonging to a component (including subcomponents)
   */
  private getComponentNodes(
    component: ArchitectureComponent,
    context: ArchitectureContext
  ): NodeInfo[] {
    const nodes: NodeInfo[] = [];
    const dirs = [component.path];

    for (const sub of component.subcomponents ?? []) {
      dirs.push(sub.path);
    }

    for (const dir of dirs) {
      const files = context.getFilesInDir(dir);
      for (const file of files) {
        nodes.push(...context.getNodesInFile(file));
      }
    }

    return nodes;
  }

  /**
   * Score each node and assign priority + reason
   */
  private scoreCandidates(
    nodes: NodeInfo[],
    component: ArchitectureComponent,
    context: ArchitectureContext,
    opts: Required<SymbolSelectionOptions>
  ): Candidate[] {
    const candidates: Candidate[] = [];

    for (const node of nodes) {
      const metrics = context.getNodeMetrics(node.id);
      const result = this.classifyNode(node, component, metrics, opts);
      if (result) {
        candidates.push({
          node,
          priority: result.priority,
          reason: result.reason,
          fanIn: metrics.fanIn,
          fanOut: metrics.fanOut,
        });
      }
    }

    return candidates;
  }

  /**
   * Classify a single node into a priority bucket.
   * Returns null if the node does not qualify for any bucket.
   */
  private classifyNode(
    node: NodeInfo,
    component: ArchitectureComponent,
    metrics: { fanIn: number; fanOut: number },
    opts: Required<SymbolSelectionOptions>
  ): { priority: number; reason: SymbolReason } | null {
    const name = node.name;
    const kind = node.kind;
    const isExported = node.isExported ?? false;

    // Priority 1: Entry points
    if (this.isEntryPoint(name, kind, component)) {
      return { priority: 1, reason: 'entry_point' };
    }

    // Priority 2: Exported APIs
    if (isExported && API_KINDS.has(kind)) {
      return { priority: 2, reason: 'exported_api' };
    }

    // Priority 3: High fan-in
    if (metrics.fanIn >= opts.highFanInThreshold) {
      return { priority: 3, reason: 'high_fan_in' };
    }

    // Priority 4: High fan-out
    if (metrics.fanOut >= opts.highFanOutThreshold) {
      return { priority: 4, reason: 'high_fan_out' };
    }

    // Priority 5: Public types (non-private type definitions)
    if (TYPE_KINDS.has(kind) && !this.isPrivateName(name)) {
      return { priority: 5, reason: 'public_type' };
    }

    return null;
  }

  /**
   * Determine if a node is an entry point
   */
  private isEntryPoint(
    name: string,
    kind: string,
    component: ArchitectureComponent
  ): boolean {
    // Explicit entry function names
    if (kind === 'function' || kind === 'method') {
      for (const pattern of ENTRY_PATTERNS) {
        if (pattern.test(name)) {
          return true;
        }
      }
    }

    // Component role indicates entry point
    if (component.role === 'entry_point') {
      // Only consider exported or top-level symbols in entry components
      if (kind === 'function' || kind === 'method' || kind === 'class') {
        return true;
      }
    }

    return false;
  }

  /**
   * Check if a name indicates a private/internal symbol
   */
  private isPrivateName(name: string): boolean {
    return name.startsWith('_') || name.startsWith('#');
  }

  /**
   * Pick top candidates sorted by priority then fan-in descending
   */
  private pickTopCandidates(
    candidates: Candidate[],
    componentId: string,
    opts: Required<SymbolSelectionOptions>
  ): ImportantSymbol[] {
    // Sort: lower priority number = higher rank, then fanIn desc
    candidates.sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority - b.priority;
      }
      return b.fanIn - a.fanIn;
    });

    const limit = opts.maxPerComponent;
    const selected = candidates.slice(0, limit);

    return selected.map((c) => this.toImportantSymbol(c, componentId));
  }

  /**
   * Convert a candidate to the public ImportantSymbol shape
   */
  private toImportantSymbol(
    candidate: Candidate,
    componentId: string
  ): ImportantSymbol {
    return {
      name: candidate.node.name,
      kind: candidate.node.kind,
      filePath: candidate.node.filePath,
      line: candidate.node.startLine,
      componentId,
      reason: candidate.reason,
      fanIn: candidate.fanIn,
      fanOut: candidate.fanOut,
    };
  }

  /**
   * For mode='all': select all public/exported symbols, still capped
   */
  private selectAllPublicSymbols(
    nodes: NodeInfo[],
    componentId: string,
    opts: Required<SymbolSelectionOptions>
  ): ImportantSymbol[] {
    const candidates: Candidate[] = [];

    for (const node of nodes) {
      if (!node.isExported && this.isPrivateName(node.name)) {
        continue;
      }
      // Skip very low-level internal symbols even in 'all' mode
      if (this.isPrivateName(node.name)) {
        continue;
      }

      candidates.push({
        node,
        priority: 99,
        reason: 'exported_api',
        fanIn: 0,
        fanOut: 0,
      });
    }

    // Sort alphabetically by filePath then name for stability
    candidates.sort((a, b) => {
      if (a.node.filePath !== b.node.filePath) {
        return a.node.filePath.localeCompare(b.node.filePath);
      }
      return a.node.name.localeCompare(b.node.name);
    });

    const limit = opts.maxPerComponent;
    const selected = candidates.slice(0, limit);

    return selected.map((c) => this.toImportantSymbol(c, componentId));
  }
}
