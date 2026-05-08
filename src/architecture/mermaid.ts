import type {
  C4Model,
  C4Element,
  C4ElementKind,
  FlowModel,
  SequenceModel,
  LayeredModel,
} from './types';

const C4_STYLES: Record<C4ElementKind, string> = {
  person: 'fill:#083B77,color:#fff,stroke:none',
  external_system: 'fill:#8C8C8C,color:#fff,stroke:none',
  system: 'fill:#1066B2,color:#fff,stroke:none',
  container: 'fill:#2E86C1,color:#fff,stroke:none',
  component: 'fill:#5DADE2,color:#000,stroke:none',
  code_element: 'fill:#AED6F1,color:#000,stroke:none',
};

const DATASTORE_STYLE = 'fill:#7D3C98,color:#fff,stroke:none';

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9]/g, '_');
}

function truncate(label: string, maxLen = 40): string {
  if (label.length <= maxLen) return label;
  return label.slice(0, maxLen - 3) + '...';
}

function isDatastore(el: C4Element): boolean {
  const lower = el.description.toLowerCase();
  return lower.includes('data store') || lower.includes('database');
}

function formatEdgeLabel(label: string, weight: number): string {
  const t = truncate(label);
  return weight > 1 ? `${t} (${weight})` : t;
}

export function renderMermaid(model: C4Model | FlowModel | SequenceModel | LayeredModel): string {
  if ('layers' in model) return renderLayered(model);
  if ('level' in model) return renderC4(model);
  if ('entryPoint' in model) return renderFlow(model);
  if ('participants' in model) return renderSequence(model);
  throw new Error('Unknown model type');
}

export function renderC4(model: C4Model): string {
  switch (model.level) {
    case 'context':
      return renderContext(model);
    case 'container':
      return renderContainer(model);
    case 'component':
      return renderComponent(model);
    case 'code':
      return renderCode(model);
  }
}

export function renderContext(model: C4Model): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: ${model.title}`);
  lines.push('---');
  lines.push('flowchart LR');

  for (const el of model.elements) {
    const id = sanitizeId(el.id);
    const name = truncate(el.name);
    if (el.kind === 'person') {
      lines.push(`  ${id}([${name}])`);
    } else if (el.kind === 'external_system') {
      lines.push(`  ${id}[[${name}]]`);
    } else if (el.kind === 'container' && isDatastore(el)) {
      lines.push(`  ${id}[(${name})]`);
    } else {
      lines.push(`  ${id}[${name}]`);
    }
  }

  for (const rel of model.relationships) {
    const src = sanitizeId(rel.source);
    const tgt = sanitizeId(rel.target);
    const label = formatEdgeLabel(rel.label, rel.weight);
    lines.push(`  ${src} -->|"${label}"| ${tgt}`);
  }

  for (const el of model.elements) {
    const id = sanitizeId(el.id);
    if (el.kind === 'container' && isDatastore(el)) {
      lines.push(`  style ${id} ${DATASTORE_STYLE}`);
    } else {
      lines.push(`  style ${id} ${C4_STYLES[el.kind]}`);
    }
  }

  lines.push(buildLegend(model));

  return lines.join('\n');
}

export function renderContainer(model: C4Model): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: ${model.title}`);
  lines.push('---');
  lines.push('flowchart TB');

  const systems = model.elements.filter(e => e.kind === 'system');
  const containers = model.elements.filter(e => e.kind === 'container');
  const externals = model.elements.filter(
    e => e.kind !== 'system' && e.kind !== 'container',
  );

  for (const el of externals) {
    const id = sanitizeId(el.id);
    const name = truncate(el.name);
    if (el.kind === 'person') {
      lines.push(`  ${id}([${name}])`);
    } else if (el.kind === 'external_system') {
      lines.push(`  ${id}[[${name}]]`);
    } else {
      lines.push(`  ${id}[${name}]`);
    }
  }

  if (containers.length > 0) {
    const sysName =
      systems.length > 0 ? truncate(systems[0]!.name) : truncate(model.title);
    const subgraphId = sanitizeId(sysName);
    lines.push(`  subgraph ${subgraphId}[${sysName}]`);
    for (const el of containers) {
      const id = sanitizeId(el.id);
      const name = truncate(el.name);
      if (isDatastore(el)) {
        lines.push(`    ${id}[(${name})]`);
      } else {
        const tech = el.technology ? `<br/>${truncate(el.technology)}` : '';
        lines.push(`    ${id}[${name}${tech}]`);
      }
    }
    lines.push('  end');
  }

  for (const rel of model.relationships) {
    const src = sanitizeId(rel.source);
    const tgt = sanitizeId(rel.target);
    const label = formatEdgeLabel(rel.label, rel.weight);
    lines.push(`  ${src} -->|"${label}"| ${tgt}`);
  }

  for (const el of model.elements) {
    const id = sanitizeId(el.id);
    if (el.kind === 'container' && isDatastore(el)) {
      lines.push(`  style ${id} ${DATASTORE_STYLE}`);
    } else {
      lines.push(`  style ${id} ${C4_STYLES[el.kind]}`);
    }
  }

  lines.push(buildLegend(model));

  return lines.join('\n');
}

export function renderComponent(model: C4Model): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: ${model.title}`);
  lines.push('---');
  lines.push('flowchart TB');

  for (const el of model.elements) {
    const id = sanitizeId(el.id);
    const name = truncate(el.name);
    let label = name;
    if (el.path) {
      label += `<br/>${truncate(el.path)}`;
    }
    if (el.publicAPI && el.publicAPI.length > 0) {
      const api = el.publicAPI.map(a => truncate(a, 20)).join(', ');
      label += `<br/>(${api})`;
    }
    lines.push(`  ${id}["${label}"]`);
  }

  for (const rel of model.relationships) {
    const src = sanitizeId(rel.source);
    const tgt = sanitizeId(rel.target);
    const label = formatEdgeLabel(rel.label, rel.weight);
    lines.push(`  ${src} -->|"${label}"| ${tgt}`);
  }

  for (const el of model.elements) {
    const id = sanitizeId(el.id);
    if (el.kind === 'container' && isDatastore(el)) {
      lines.push(`  style ${id} ${DATASTORE_STYLE}`);
    } else {
      lines.push(`  style ${id} ${C4_STYLES[el.kind]}`);
    }
  }

  return lines.join('\n');
}

export function renderCode(model: C4Model): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: ${model.title}`);
  lines.push('---');
  lines.push('classDiagram');

  const nameMap = new Map<string, string>();
  for (const el of model.elements) {
    nameMap.set(el.id, sanitizeId(el.name));
  }

  for (const el of model.elements) {
    const name = sanitizeId(el.name);
    if (el.publicAPI && el.publicAPI.length > 0) {
      lines.push(`  class ${name} {`);
      for (const member of el.publicAPI) {
        lines.push(`    ${truncate(member)}`);
      }
      lines.push('  }');
    } else {
      lines.push(`  class ${name}`);
    }
  }

  for (const rel of model.relationships) {
    const src = nameMap.get(rel.source) ?? sanitizeId(rel.source);
    const tgt = nameMap.get(rel.target) ?? sanitizeId(rel.target);
    const lowerLabel = rel.label.toLowerCase();
    if (lowerLabel === 'extends') {
      lines.push(`  ${src} --|> ${tgt}`);
    } else if (lowerLabel === 'implements') {
      lines.push(`  ${src} ..|> ${tgt}`);
    } else {
      const label = formatEdgeLabel(rel.label, rel.weight);
      lines.push(`  ${src} --> ${tgt} : ${label}`);
    }
  }

  return lines.join('\n');
}

export function renderFlow(model: FlowModel): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push('title: Call Flow');
  lines.push('---');
  lines.push('flowchart TD');
  lines.push('  classDef highlight fill:#FF6B35,color:#fff,stroke:none');

  for (const step of model.steps) {
    const id = sanitizeId(step.id);
    const name = truncate(step.name);
    const sub = `${step.kind}: ${truncate(step.filePath)}`;
    const label = `${name}<br/>${sub}`;
    if (step.id === model.entryPoint) {
      lines.push(`  ${id}["${label}"]:::highlight`);
    } else {
      lines.push(`  ${id}["${label}"]`);
    }
  }

  for (const step of model.steps) {
    const src = sanitizeId(step.id);
    for (const call of step.calls) {
      const tgt = sanitizeId(call);
      lines.push(`  ${src} -->|"calls"| ${tgt}`);
    }
  }

  return lines.join('\n');
}

export function renderSequence(model: SequenceModel): string {
  const lines: string[] = [];
  lines.push('---');
  lines.push('title: Sequence');
  lines.push('---');
  lines.push('sequenceDiagram');

  const pNameMap = new Map<string, string>();
  for (const p of model.participants) {
    const name = truncate(p.name);
    pNameMap.set(p.id, name);
    lines.push(`  participant ${sanitizeId(name)}`);
  }

  const sorted = [...model.messages].sort((a, b) => a.order - b.order);
  for (const msg of sorted) {
    const from = sanitizeId(pNameMap.get(msg.from) ?? msg.from);
    const to = sanitizeId(pNameMap.get(msg.to) ?? msg.to);
    const label = truncate(msg.label);
    lines.push(`  ${from} ->> ${to}: ${label}`);
  }

  return lines.join('\n');
}

function buildLegend(model: C4Model): string {
  const lines: string[] = [];
  lines.push('');
  lines.push('  subgraph Legend[Legend]');

  const seenKinds = new Set<C4ElementKind>();
  for (const el of model.elements) {
    if (seenKinds.has(el.kind)) continue;
    seenKinds.add(el.kind);
    const legendId = `legend_${el.kind}`;
    const displayName = el.kind.replace(/_/g, ' ');
    lines.push(`    ${legendId}[${displayName}]`);
  }

  const hasDatastore = model.elements.some(e => isDatastore(e));
  if (hasDatastore) {
    lines.push('    legend_datastore[data store]');
  }

  lines.push('  end');

  for (const kind of seenKinds) {
    lines.push(`  style legend_${kind} ${C4_STYLES[kind]}`);
  }
  if (hasDatastore) {
    lines.push(`  style legend_datastore ${DATASTORE_STYLE}`);
  }

  return lines.join('\n');
}

function renderLayered(model: LayeredModel): string {
  const lines: string[] = [];
  lines.push('graph TB');

  for (let i = 0; i < model.layers.length; i++) {
    const layer = model.layers[i]!;
    const layerId = sanitizeId(`layer_${layer.name}`);
    lines.push(`  subgraph ${layerId} ["${layer.name}${layer.technology ? ` (${layer.technology})` : ''}"]`);
    for (const el of layer.elements) {
      const elId = sanitizeId(`${layer.name}_${el.name}`);
      const itemsStr = el.items.slice(0, 5).join('<br/>');
      const moreStr = el.items.length > 5 ? `<br/>+${el.items.length - 5} more` : '';
      lines.push(`    ${elId}["${el.name}<br/><small>${itemsStr}${moreStr}</small>"]`);
    }
    lines.push('  end');
  }

  for (let i = 0; i < model.layerRelationships.length; i++) {
    const rel = model.layerRelationships[i]!;
    const fromId = sanitizeId(`layer_${rel.fromLayer}`);
    const toId = sanitizeId(`layer_${rel.toLayer}`);
    lines.push(`  ${fromId} -->|"${rel.connectorLabel || rel.label}"| ${toId}`);
  }

  for (const layer of model.layers) {
    lines.push(`  style ${sanitizeId(`layer_${layer.name}`)} fill:#2E86C1,color:#fff,stroke:none`);
  }

  return lines.join('\n');
}
