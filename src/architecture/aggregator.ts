export interface AggregationContext {
  getNodesByKind(kind: string): Array<{ id: string; name: string; kind: string; filePath: string; qualifiedName: string; isExported?: boolean; signature?: string; startLine?: number }>;
  getNodesInFile(filePath: string): Array<{ id: string; name: string; kind: string; filePath: string; qualifiedName: string; isExported?: boolean; signature?: string }>;
  getModuleStructure(): Map<string, string[]>;
  getFileDependencies(filePath: string): string[];
  getFileDependents(filePath: string): string[];
  getExportedSymbols(filePath: string): Array<{ name: string; kind: string; qualifiedName: string; isExported?: boolean }>;
  getAllFilePaths(): string[];
  getStats(): { nodeCount: number; edgeCount: number; fileCount: number };
  traverseBFS(startId: string, options?: { maxDepth?: number; edgeKinds?: string[]; direction?: string; limit?: number }): { nodes: Map<string, any>; edges: Array<{ source: string; target: string; kind: string }>; roots: string[] };
  getTypeHierarchy(nodeId: string): { nodes: Map<string, any>; edges: Array<{ source: string; target: string; kind: string }>; roots: string[] };
  getChildren(nodeId: string): Array<{ id: string; name: string; kind: string; filePath: string; signature?: string }>;
  findRelevantContext(query: string, options?: any): Promise<{ nodes: Map<string, any>; edges: Array<any>; roots: string[] }>;
  getCode(nodeId: string): Promise<string | null>;
}

export class Aggregator {
  constructor(
    private projectRoot: string,
    private ctx: AggregationContext
  ) {}

  getProjectRoot(): string {
    return this.projectRoot;
  }

  getContext(): AggregationContext {
    return this.ctx;
  }
}
