import type {
  ArchitectureModel,
  ArchitectureComponent,
  ArchitectureGroup,
  ExternalNode,
  ArchitectureEdge,
  ArchitectureFlow,
  ImportantSymbol,
} from './model';

/**
 * Nested D2 renderer - produces hierarchical D2 DSL with containers for
 * groups, components, and subcomponents.
 *
 * Suitable for d2/svg/png/json output formats where D2 binary handles
 * nested containers correctly.
 */
export class NestedD2Renderer {
  render(model: ArchitectureModel): string {
    const lines: string[] = [];
    lines.push('direction: down');
    lines.push('');

    const rootId = this.d2Id(model.root.id);
    lines.push(`${rootId}: ${this.d2Label(model.root.label)} {`);

    // Track grouped components to avoid rendering them twice
    const groupedComponentIds = new Set<string>();
    for (const group of model.groups) {
      for (const compId of group.componentIds) {
        groupedComponentIds.add(compId);
      }
    }

    // Render groups with their components
    for (const group of model.groups) {
      this.renderGroup(lines, group, model, '  ');
    }

    // Render ungrouped components at root level
    for (const comp of model.components) {
      if (!groupedComponentIds.has(comp.id)) {
        this.renderComponent(lines, comp, model.symbols, '  ');
      }
    }

    lines.push('}');
    lines.push('');

    // External nodes outside the root container
    for (const ext of model.externalNodes) {
      this.renderExternalNode(lines, ext);
    }
    if (model.externalNodes.length > 0) {
      lines.push('');
    }

    // Edges
    this.renderEdges(lines, model.edges, model.flows);

    return lines.join('\n');
  }

  private renderGroup(
    lines: string[],
    group: ArchitectureGroup,
    model: ArchitectureModel,
    indent: string
  ): void {
    const groupId = this.d2Id(group.id);
    lines.push(`${indent}${groupId}: ${this.d2Label(group.label)} {`);
    for (const compId of group.componentIds) {
      const comp = model.components.find(c => c.id === compId);
      if (comp) {
        this.renderComponent(lines, comp, model.symbols, indent + '  ');
      }
    }
    lines.push(`${indent}}`);
  }

  private renderComponent(
    lines: string[],
    comp: ArchitectureComponent,
    symbols: ImportantSymbol[],
    indent: string
  ): void {
    const compId = this.d2Id(comp.id);
    const label = this.componentLabel(comp, symbols);
    if (comp.subcomponents.length > 0) {
      lines.push(
        `${indent}${compId}: ${this.d2Label(label)} {`
      );
      for (const sub of comp.subcomponents) {
        const subId = this.d2Id(sub.id);
        lines.push(
          `${indent}  ${subId}: ${this.d2Label(`${sub.label} (${sub.nodeCount})`)}`
        );
      }
      lines.push(`${indent}}`);
    } else {
      lines.push(
        `${indent}${compId}: ${this.d2Label(label)}`
      );
    }
  }

  private renderExternalNode(lines: string[], ext: ExternalNode): void {
    const extId = this.d2Id(ext.id);
    if (ext.kind === 'database') {
      lines.push(`${extId}: {`);
      lines.push('  shape: cylinder');
      lines.push(`  label: ${this.d2Label(ext.label)}`);
      lines.push('}');
    } else if (ext.kind === 'user') {
      lines.push(`${extId}: {`);
      lines.push('  shape: person');
      lines.push(`  label: ${this.d2Label(ext.label)}`);
      lines.push('}');
    } else {
      lines.push(`${extId}: ${this.d2Label(ext.label)}`);
      lines.push(`${extId}.style.stroke-dash: 3`);
    }
  }

  private renderEdges(lines: string[], edges: ArchitectureEdge[], flows: ArchitectureFlow[]): void {
    const seen = new Set<string>();
    const flowLabels = this.buildFlowLabels(flows);
    for (const edge of edges) {
      const srcId = this.d2Id(edge.source);
      const tgtId = this.d2Id(edge.target);
      const key = `${srcId}->${tgtId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const flowLabel = flowLabels.get(`${edge.source}->${edge.target}`);
      const label = flowLabel || edge.label || edge.kind;
      this.renderEdge(lines, srcId, tgtId, label, Boolean(flowLabel || edge.highlighted));
    }

    for (const flow of flows) {
      for (let i = 0; i < flow.path.length - 1; i++) {
        const srcId = this.d2Id(flow.path[i]!);
        const tgtId = this.d2Id(flow.path[i + 1]!);
        const key = `${srcId}->${tgtId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        this.renderEdge(lines, srcId, tgtId, this.flowLabel(flow), true);
      }
    }
  }

  private renderEdge(lines: string[], srcId: string, tgtId: string, label: string, highlighted: boolean): void {
    if (!highlighted) {
      lines.push(`${srcId} -> ${tgtId}: ${this.d2Label(label)}`);
      return;
    }
    lines.push(`${srcId} -> ${tgtId}: ${this.d2Label(label)} {`);
    lines.push('  style.stroke: "#d97706"');
    lines.push('  style.stroke-width: 3');
    lines.push('}');
  }

  private componentLabel(comp: ArchitectureComponent, symbols: ImportantSymbol[]): string {
    const symbolNames = symbols
      .filter(symbol => symbol.componentId === comp.id)
      .slice(0, 4)
      .map(symbol => symbol.name);
    const suffix = symbolNames.length > 0 ? ` | ${symbolNames.join(', ')}` : '';
    return `${comp.label} (${comp.nodeCount})${suffix}`;
  }

  private buildFlowLabels(flows: ArchitectureFlow[]): Map<string, string> {
    const labels = new Map<string, string>();
    for (const flow of flows) {
      for (let i = 0; i < flow.path.length - 1; i++) {
        labels.set(`${flow.path[i]}->${flow.path[i + 1]}`, this.flowLabel(flow));
      }
    }
    return labels;
  }

  private flowLabel(flow: ArchitectureFlow): string {
    return flow.kind.replace(/_/g, ' ');
  }

  private d2Id(raw: string): string {
    return raw
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .replace(/^_+/, '')
      .replace(/_+/g, '_');
  }

  private d2Label(text: string): string {
    return `"${text
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\$/g, '\\$')}"`;
  }
}
