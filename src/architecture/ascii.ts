import type {
  C4Model,
  C4Element,
  C4ElementKind,
  FlowModel,
  FlowStep,
  SequenceModel,
} from './types';

const KIND_ICON: Record<C4ElementKind, string> = {
  person: '\u263A',
  external_system: '\u25A3',
  system: '\u2588',
  container: '\u2593',
  component: '\u2592',
  code_element: '\u2591',
};

const KIND_LABEL: Record<C4ElementKind, string> = {
  person: 'Person',
  external_system: 'External',
  system: 'System',
  container: 'Container',
  component: 'Component',
  code_element: 'Code',
};

function maxNameLen(elements: C4Element[]): number {
  return elements.reduce((m, e) => Math.max(m, e.name.length), 0);
}

function isDatastore(el: C4Element): boolean {
  const lower = el.description.toLowerCase();
  return lower.includes('data store') || lower.includes('database');
}

export function renderAscii(model: C4Model | FlowModel | SequenceModel): string {
  if ('level' in model) return renderC4Ascii(model);
  if ('entryPoint' in model) return renderFlowAscii(model);
  if ('participants' in model) return renderSequenceAscii(model);
  throw new Error('Unknown model type');
}

function renderC4Ascii(model: C4Model): string {
  switch (model.level) {
    case 'context':
      return renderContextAscii(model);
    case 'container':
      return renderContainerAscii(model);
    case 'component':
      return renderComponentAscii(model);
    case 'code':
      return renderCodeAscii(model);
  }
}

function renderContextAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const system = model.elements.filter(e => e.kind === 'system');
  const externals = model.elements.filter(e => e.kind !== 'system');

  if (system.length > 0) {
    lines.push('[ System ]');
    for (const el of system) {
      lines.push(`  ${KIND_ICON[el.kind]} ${el.name}`);
      if (el.description) lines.push(`    ${el.description}`);
    }
    lines.push('');
  }

  if (externals.length > 0) {
    lines.push('[ External Dependencies ]');
    for (const el of externals) {
      lines.push(`  ${KIND_ICON[el.kind]} ${el.name}`);
    }
    lines.push('');
  }

  if (model.relationships.length > 0) {
    lines.push('[ Relationships ]');
    for (const rel of model.relationships) {
      const src = model.elements.find(e => e.id === rel.source);
      const tgt = model.elements.find(e => e.id === rel.target);
      const srcName = src?.name ?? rel.source;
      const tgtName = tgt?.name ?? rel.target;
      const label = rel.weight > 1 ? `${rel.label} (x${rel.weight})` : rel.label;
      lines.push(`  ${srcName} ──${label}──▶ ${tgtName}`);
    }
    lines.push('');
  }

  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderContainerAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const systems = model.elements.filter(e => e.kind === 'system');
  const containers = model.elements.filter(e => e.kind === 'container');
  const externals = model.elements.filter(e => e.kind !== 'system' && e.kind !== 'container');

  const sysName = systems.length > 0 ? systems[0]!.name : model.title;
  lines.push(`\u250C\u2500\u2500 ${sysName} \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2510`);
  for (const el of containers) {
    const tech = el.technology ? ` [${el.technology}]` : '';
    const ds = isDatastore(el) ? ' (data store)' : '';
    lines.push(`\u2502  ${KIND_ICON[el.kind]} ${el.name}${tech}${ds}`);
  }
  lines.push(`\u2514\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2518`);
  lines.push('');

  if (externals.length > 0) {
    lines.push('[ External ]');
    for (const el of externals) {
      lines.push(`  ${KIND_ICON[el.kind]} ${el.name}`);
    }
    lines.push('');
  }

  if (model.relationships.length > 0) {
    lines.push('[ Relationships ]');
    for (const rel of model.relationships) {
      const src = model.elements.find(e => e.id === rel.source);
      const tgt = model.elements.find(e => e.id === rel.target);
      const srcName = src?.name ?? rel.source;
      const tgtName = tgt?.name ?? rel.target;
      const label = rel.weight > 1 ? `${rel.label} (x${rel.weight})` : rel.label;
      lines.push(`  ${srcName} ──${label}──▶ ${tgtName}`);
    }
    lines.push('');
  }

  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderComponentAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const maxLen = maxNameLen(model.elements);

  for (const el of model.elements) {
    const namePad = Math.max(maxLen, 10);
    const header = `${KIND_ICON[el.kind]} ${el.name}`;
    lines.push(`  \u250C${'\u2500'.repeat(namePad + 4)}\u2510`);
    lines.push(`  \u2502 ${header}${' '.repeat(Math.max(0, namePad - header.length + 3))}\u2502`);
    if (el.path) {
      const pathLine = `Path: ${el.path}`;
      lines.push(`  \u2502 ${pathLine}${' '.repeat(Math.max(0, namePad + 2 - pathLine.length))}\u2502`);
    }
    if (el.publicAPI && el.publicAPI.length > 0) {
      const apiStr = el.publicAPI.slice(0, 5).join(', ') + (el.publicAPI.length > 5 ? ', ...' : '');
      const apiLine = `API: ${apiStr}`;
      lines.push(`  \u2502 ${apiLine}${' '.repeat(Math.max(0, namePad + 2 - apiLine.length))}\u2502`);
    }
    lines.push(`  \u2514${'\u2500'.repeat(namePad + 4)}\u2518`);
    lines.push('');
  }

  if (model.relationships.length > 0) {
    lines.push('[ Relationships ]');
    for (const rel of model.relationships) {
      const src = model.elements.find(e => e.id === rel.source);
      const tgt = model.elements.find(e => e.id === rel.target);
      const srcName = src?.name ?? rel.source;
      const tgtName = tgt?.name ?? rel.target;
      const label = rel.weight > 1 ? `${rel.label} (x${rel.weight})` : rel.label;
      lines.push(`  ${srcName} ──${label}──▶ ${tgtName}`);
    }
    lines.push('');
  }

  lines.push(buildC4Legend(model));
  return lines.join('\n');
}

function renderCodeAscii(model: C4Model): string {
  const lines: string[] = [];
  lines.push(`\u2550\u2550\u2550 ${model.title} \u2550\u2550\u2550`);
  lines.push('');

  const nameMap = new Map<string, string>();
  for (const el of model.elements) {
    nameMap.set(el.id, el.name);
  }

  for (const el of model.elements) {
    if (el.publicAPI && el.publicAPI.length > 0) {
      lines.push(`  class ${el.name} {`);
      for (const member of el.publicAPI) {
        lines.push(`    ${member}`);
      }
      lines.push('  }');
    } else {
      lines.push(`  class ${el.name}`);
    }
  }

  lines.push('');

  if (model.relationships.length > 0) {
    lines.push('[ Relationships ]');
    for (const rel of model.relationships) {
      const srcName = nameMap.get(rel.source) ?? rel.source;
      const tgtName = nameMap.get(rel.target) ?? rel.target;
      const arrow = rel.label.toLowerCase() === 'extends'
        ? '──extends──▶'
        : rel.label.toLowerCase() === 'implements'
          ? '- - implements - -▶'
          : `──${rel.label}──▶`;
      lines.push(`  ${srcName} ${arrow} ${tgtName}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function renderFlowAscii(model: FlowModel): string {
  const lines: string[] = [];
  lines.push('\u2550\u2550\u2550 Call Flow \u2550\u2550\u2550');
  lines.push(`Entry: ${model.entryPoint}`);
  lines.push('');

  const stepMap = new Map<string, FlowStep>();
  for (const step of model.steps) {
    stepMap.set(step.id, step);
  }

  const visited = new Set<string>();
  const indent = (depth: number) => '  '.repeat(depth);

  function walk(stepId: string, depth: number): void {
    if (visited.has(stepId) || depth > 10) return;
    visited.add(stepId);
    const step = stepMap.get(stepId);
    if (!step) return;

    const arrow = depth === 0 ? '★' : '→';
    lines.push(`${indent(depth)}${arrow} ${step.name} (${step.kind}: ${step.filePath})`);
    for (const call of step.calls) {
      walk(call, depth + 1);
    }
  }

  walk(model.entryPoint, 0);
  return lines.join('\n');
}

function renderSequenceAscii(model: SequenceModel): string {
  const lines: string[] = [];
  lines.push('\u2550\u2550\u2550 Sequence \u2550\u2550\u2550');
  lines.push('');

  lines.push('[ Participants ]');
  for (const p of model.participants) {
    lines.push(`  ${p.kind === 'class' ? '◆' : '◇'} ${p.name} (${p.path})`);
  }
  lines.push('');

  lines.push('[ Messages ]');
  const sorted = [...model.messages].sort((a, b) => a.order - b.order);
  const pNameMap = new Map<string, string>();
  for (const p of model.participants) {
    pNameMap.set(p.id, p.name);
  }
  for (const msg of sorted) {
    const from = pNameMap.get(msg.from) ?? msg.from;
    const to = pNameMap.get(msg.to) ?? msg.to;
    lines.push(`  ${from} ──${msg.label}──▶ ${to}`);
  }

  return lines.join('\n');
}

function buildC4Legend(model: C4Model): string {
  const lines: string[] = [];
  const seenKinds = new Set<C4ElementKind>();
  for (const el of model.elements) {
    seenKinds.add(el.kind);
  }
  lines.push('[ Legend ]');
  for (const kind of seenKinds) {
    lines.push(`  ${KIND_ICON[kind]} ${KIND_LABEL[kind]}`);
  }
  const hasDatastore = model.elements.some(e => isDatastore(e));
  if (hasDatastore) {
    lines.push(`  ◉ Data Store`);
  }
  return lines.join('\n');
}
