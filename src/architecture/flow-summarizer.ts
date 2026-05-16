/**
 * Flow Summarizer - Core control/data flow detection
 * 
 * Identifies 5-8 core flows from entry symbols and call graphs.
 * Maps call paths to component/group level and filters infrastructure noise.
 */

import type { 
  ArchitectureComponent, 
  ArchitectureFlow, 
  FlowDetectionOptions
} from './model';
import { 
  DEFAULT_ENTRY_PATTERNS,
  DEFAULT_INFRASTRUCTURE_FILTERS 
} from './model';
import type { ArchitectureContext, NodeInfo } from './context';

// Re-export constants for convenience
export { DEFAULT_ENTRY_PATTERNS, DEFAULT_INFRASTRUCTURE_FILTERS };

/**
 * Flow summarizer that detects core control/data flows
 */
export class FlowSummarizer {
  private options: Required<FlowDetectionOptions>;

  constructor(options?: FlowDetectionOptions) {
    this.options = {
      maxFlows: options?.maxFlows ?? 8,
      infrastructureFilters: options?.infrastructureFilters ?? [...DEFAULT_INFRASTRUCTURE_FILTERS],
      entryPointPatterns: options?.entryPointPatterns ?? [...DEFAULT_ENTRY_PATTERNS],
    };
  }

  /**
   * Summarize core flows from entry components and call graph
   */
  summarizeFlows(
    entryComponents: ArchitectureComponent[],
    components: ArchitectureComponent[],
    context: ArchitectureContext,
    options?: FlowDetectionOptions
  ): ArchitectureFlow[] {
    // Merge options
    const mergedOptions: Required<FlowDetectionOptions> = {
      maxFlows: options?.maxFlows ?? this.options.maxFlows,
      infrastructureFilters: options?.infrastructureFilters ?? this.options.infrastructureFilters,
      entryPointPatterns: options?.entryPointPatterns ?? this.options.entryPointPatterns,
    };

    // Step 1: Identify entry symbols from entry components
    const entrySymbols = this.identifyEntrySymbols(entryComponents, context, mergedOptions);

    // Step 2: BFS traversal from each entry symbol
    const allPaths: FlowPath[] = [];
    for (const entrySymbol of entrySymbols) {
      const paths = this.traverseFromEntry(entrySymbol, components, context, mergedOptions);
      allPaths.push(...paths);
    }

    // Step 3 & 4: Filter infrastructure and cluster paths
    const filteredPaths = this.filterAndClusterPaths(allPaths, components, mergedOptions);

    // Step 5: Select top flows up to maxFlows
    const selectedFlows = this.selectTopFlows(filteredPaths, mergedOptions.maxFlows);

    // Convert to ArchitectureFlow format
    return this.convertToArchitectureFlows(selectedFlows);
  }

  /**
   * Step 1: Identify entry symbols from entry components using patterns
   */
  private identifyEntrySymbols(
    entryComponents: ArchitectureComponent[],
    context: ArchitectureContext,
    detectOptions: Required<FlowDetectionOptions>
  ): NodeInfo[] {
    const entrySymbols: NodeInfo[] = [];

    for (const component of entryComponents) {
      // Get all nodes in the component's path
      const files = context.getFilesInDir(component.path);
      
      for (const file of files) {
        const nodes = context.getNodesInFile(file);
        
        for (const node of nodes) {
          // Check if node name matches any entry point pattern
          if (this.matchesEntryPattern(node.name, detectOptions.entryPointPatterns)) {
            entrySymbols.push(node);
          }
        }
      }
    }

    // Also search for entry symbols globally using patterns
    for (const pattern of detectOptions.entryPointPatterns) {
      if (pattern instanceof RegExp) {
        const searchPattern = this.regexToSearchPattern(pattern);
        const matches = context.searchNodes(searchPattern, { limit: 50 });
        
        for (const match of matches) {
          if (this.matchesEntryPattern(match.name, detectOptions.entryPointPatterns)) {
            // Avoid duplicates
            if (!entrySymbols.some(s => s.id === match.id)) {
              entrySymbols.push(match);
            }
          }
        }
      }
    }

    return entrySymbols;
  }

  /**
   * Check if a symbol name matches any entry pattern
   */
  private matchesEntryPattern(name: string, patterns: RegExp[]): boolean {
    return patterns.some(pattern => pattern.test(name));
  }

  /**
   * Convert regex to search pattern string for context.searchNodes
   */
  private regexToSearchPattern(regex: RegExp): string {
    // Extract pattern without anchors for fuzzy matching
    const pattern = regex.source;
    // Remove ^ and $ anchors for broader matching
    return pattern.replace(/^\^?/, '').replace(/\$?$/, '');
  }

  /**
   * Step 2: BFS traversal from an entry symbol
   */
  private traverseFromEntry(
    entrySymbol: NodeInfo,
    components: ArchitectureComponent[],
    context: ArchitectureContext,
    _options: Required<FlowDetectionOptions>
  ): FlowPath[] {
    const paths: FlowPath[] = [];
    
    // BFS traversal with limit
    const result = context.traverseBFS([entrySymbol.id], {
      maxDepth: 5,
      edgeKinds: ['calls', 'control_flow'],
      direction: 'outgoing',
      limit: 100,
    });

    // Map node IDs to components
    const nodeToComponent = new Map<string, string>();
    for (const [nodeId, node] of Array.from(result.nodes.entries())) {
      const component = this.findComponentForNode(node, components);
      if (component) {
        nodeToComponent.set(nodeId, component.id);
      }
    }

    // Build component-level paths from edges
    const componentPaths = this.buildComponentPaths(result.edges, nodeToComponent, entrySymbol);
    
    for (const path of componentPaths) {
      paths.push({
        entrySymbol: entrySymbol.name,
        entryComponent: nodeToComponent.get(entrySymbol.id) ?? 'unknown',
        components: path,
        frequency: 1,
      });
    }

    return paths;
  }

  /**
   * Find which component a node belongs to
   */
  private findComponentForNode(
    node: NodeInfo,
    components: ArchitectureComponent[]
  ): ArchitectureComponent | undefined {
    // Match by file path
    for (const component of components) {
      if (node.filePath.startsWith(component.path)) {
        return component;
      }
      // Check subcomponents
      for (const sub of component.subcomponents) {
        if (node.filePath.startsWith(sub.path)) {
          return component;
        }
      }
    }
    return undefined;
  }
  
  /**
   * Build component-level paths from edges
   */
  private buildComponentPaths(
    edges: Array<{ source: string; target: string; kind: string }>,
    nodeToComponent: Map<string, string>,
    entrySymbol: NodeInfo
  ): string[][] {
    const paths: string[][] = [];
    const adjacency = new Map<string, string[]>();
    
    // Build adjacency list at component level
    for (const edge of edges) {
      const sourceComponent = nodeToComponent.get(edge.source);
      const targetComponent = nodeToComponent.get(edge.target);
      
      if (sourceComponent && targetComponent && sourceComponent !== targetComponent) {
        if (!adjacency.has(sourceComponent)) {
          adjacency.set(sourceComponent, []);
        }
        if (!adjacency.get(sourceComponent)!.includes(targetComponent)) {
          adjacency.get(sourceComponent)!.push(targetComponent);
        }
      }
    }

    // Generate paths using DFS from entry component
    const entryComponent = nodeToComponent.get(entrySymbol.id);
    if (entryComponent) {
      this.dfsPaths(entryComponent, adjacency, new Set([entryComponent]), [entryComponent], paths, 6);
    }

    return paths.length > 0 ? paths : [[entryComponent ?? 'unknown']];
  }

  /**
   * DFS to find all paths in component graph
   */
  private dfsPaths(
    current: string,
    adjacency: Map<string, string[]>,
    visited: Set<string>,
    currentPath: string[],
    allPaths: string[][],
    maxDepth: number
  ): void {
    if (currentPath.length >= maxDepth) {
      allPaths.push([...currentPath]);
      return;
    }

    const neighbors = adjacency.get(current) ?? [];
    let extended = false;

    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        currentPath.push(neighbor);
        this.dfsPaths(neighbor, adjacency, visited, currentPath, allPaths, maxDepth);
        currentPath.pop();
        visited.delete(neighbor);
        extended = true;
      }
    }

    if (!extended) {
      allPaths.push([...currentPath]);
    }
  }

  /**
   * Step 3 & 4: Filter infrastructure components and cluster similar paths
   */
  private filterAndClusterPaths(
    paths: FlowPath[],
    components: ArchitectureComponent[],
    options: Required<FlowDetectionOptions>
  ): FlowPath[] {
    // Filter infrastructure components from paths
    const filteredPaths: FlowPath[] = [];
    
    for (const path of paths) {
      const filteredComponents = path.components.filter(compId => {
        const component = components.find(c => c.id === compId);
        if (!component) return true;
        
        // Check if component label matches any infrastructure filter
        const label = component.label.toLowerCase();
        return !options.infrastructureFilters.some(filter => 
          label.includes(filter.toLowerCase())
        );
      });

      // Only keep paths with at least 2 components after filtering
      if (filteredComponents.length >= 2) {
        filteredPaths.push({
          ...path,
          components: filteredComponents,
        });
      }
    }

    // Cluster similar paths (same start and end)
    const clusters = new Map<string, FlowPath[]>();
    
    for (const path of filteredPaths) {
      const start = path.components[0];
      const end = path.components[path.components.length - 1];
      const key = `${start}::${end}`;
      
      if (!clusters.has(key)) {
        clusters.set(key, []);
      }
      clusters.get(key)!.push(path);
    }

    // Select representative path from each cluster (most frequent or longest)
    const clusteredPaths: FlowPath[] = [];
    
    for (const cluster of Array.from(clusters.values())) {
      if (cluster.length === 0) continue;
      
      // Sort by frequency (desc), then by length (desc)
      cluster.sort((a, b) => {
        if (b.frequency !== a.frequency) {
          return b.frequency - a.frequency;
        }
        return b.components.length - a.components.length;
      });
      
      // Take the most representative path
      const representative = cluster[0]!;
      representative.frequency = cluster.length; // Update frequency to cluster size
      clusteredPaths.push(representative);
    }

    return clusteredPaths;
  }

  /**
   * Step 5: Select top N flows based on coverage and variety
   */
  private selectTopFlows(paths: FlowPath[], maxFlows: number): FlowPath[] {
    // Score each path
    const scoredPaths = paths.map(path => {
      const score = this.calculateFlowScore(path, paths);
      return { path, score };
    });

    // Sort by score
    scoredPaths.sort((a, b) => b.score - a.score);

    // Select flows ensuring variety (different entry points and lengths)
    const selected: FlowPath[] = [];
    const usedEntryPoints = new Set<string>();
    const usedLengths = new Set<number>();

    for (const { path } of scoredPaths) {
      if (selected.length >= maxFlows) break;

      const entryPoint = path.entrySymbol;
      const length = path.components.length;

      // Prefer variety in entry points and path lengths
      if (!usedEntryPoints.has(entryPoint) || !usedLengths.has(length) || selected.length < maxFlows / 2) {
        selected.push(path);
        usedEntryPoints.add(entryPoint);
        usedLengths.add(length);
      }
    }

    return selected;
  }

  /**
   * Calculate a score for flow importance
   */
  private calculateFlowScore(path: FlowPath, _allPaths: FlowPath[]): number {
    let score = 0;

    // Frequency score
    score += path.frequency * 10;

    // Length score (moderate length preferred)
    const length = path.components.length;
    if (length >= 3 && length <= 6) {
      score += 20;
    } else if (length > 6) {
      score += 10;
    } else {
      score += length * 5;
    }

    // Entry point importance (main, run, start get higher scores)
    const entryLower = path.entrySymbol.toLowerCase();
    if (['main', 'run', 'start', 'execute'].includes(entryLower)) {
      score += 30;
    } else if (entryLower.includes('handle') || entryLower.includes('command')) {
      score += 20;
    } else {
      score += 10;
    }

    return score;
  }

  /**
   * Convert internal FlowPath to ArchitectureFlow format
   */
  private convertToArchitectureFlows(paths: FlowPath[]): ArchitectureFlow[] {
    return paths.map((path, index) => {
      const kind = this.inferFlowKind(path);
      const label = this.generateFlowLabel(path, kind);
      const description = this.generateFlowDescription(path, kind);

      return {
        id: `flow_${index + 1}`,
        label,
        path: path.components,
        description,
        kind,
      };
    });
  }

  /**
   * Infer the type of flow based on path characteristics
   */
  private inferFlowKind(path: FlowPath): ArchitectureFlow['kind'] {
    const entryLower = path.entrySymbol.toLowerCase();
    const firstComponent = path.components[0]?.toLowerCase() ?? '';

    // Command flow: CLI commands, handlers
    if (entryLower.includes('command') || 
        entryLower.includes('cli') ||
        entryLower.includes('handle') ||
        firstComponent.includes('cli') ||
        firstComponent.includes('command')) {
      return 'command_flow';
    }

    // Request flow: API endpoints, routes, controllers
    if (entryLower.includes('route') || 
        entryLower.includes('api') ||
        entryLower.includes('request') ||
        entryLower.includes('controller') ||
        firstComponent.includes('api') ||
        firstComponent.includes('route')) {
      return 'request_flow';
    }

    // Event flow: event handlers, listeners
    if (entryLower.includes('event') || 
        entryLower.includes('listen') ||
        entryLower.includes('on') ||
        firstComponent.includes('event')) {
      return 'event_flow';
    }

    // Default to data flow
    return 'data_flow';
  }

  /**
   * Generate a human-readable label for the flow
   */
  private generateFlowLabel(path: FlowPath, kind: ArchitectureFlow['kind']): string {
    const entry = path.entrySymbol;
    const components = path.components;
    
    if (components.length >= 2) {
      const start = components[0]!;
      const end = components[components.length - 1]!;
      
      switch (kind) {
        case 'command_flow':
          return `${this.capitalize(entry)} Command Flow`;
        case 'request_flow':
          return `${this.capitalize(entry)} Request Flow`;
        case 'event_flow':
          return `${this.capitalize(entry)} Event Flow`;
        case 'data_flow':
        default:
          return `${this.capitalize(start)} to ${this.capitalize(end)} Flow`;
      }
    }
    
    return `${this.capitalize(entry)} Flow`;
  }

  /**
   * Generate a description for the flow
   */
  private generateFlowDescription(path: FlowPath, kind: ArchitectureFlow['kind']): string {
    const components = path.components;
    const componentList = components.map(c => this.capitalize(c)).join(' → ');
    
    switch (kind) {
      case 'command_flow':
        return `CLI command "${path.entrySymbol}" processing through ${componentList}`;
      case 'request_flow':
        return `API request "${path.entrySymbol}" handled through ${componentList}`;
      case 'event_flow':
        return `Event "${path.entrySymbol}" processed through ${componentList}`;
      case 'data_flow':
      default:
        return `Data flow from ${components[0]} through ${componentList}`;
    }
  }

  /**
   * Capitalize first letter
   */
  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

/**
 * Internal representation of a flow path
 */
interface FlowPath {
  entrySymbol: string;
  entryComponent: string;
  components: string[];
  frequency: number;
}
