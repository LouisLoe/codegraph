import type { ArchitectureOptions } from './types';
import { ArchitectureDetector } from './detector';
import { Aggregator, AggregationContext } from './aggregator';
import { generateArchitectureD2, generateFlowD2, generateSequenceD2 } from './d2-generator';
import { renderD2, D2OutputFormat } from './d2-renderer';

export class ArchitectureBuilder {
  private detector: ArchitectureDetector;
  private aggregator: Aggregator;

  constructor(
    projectRoot: string,
    ctx: AggregationContext,
    detectedFrameworks: string[]
  ) {
    this.detector = new ArchitectureDetector(projectRoot, detectedFrameworks);
    this.aggregator = new Aggregator(projectRoot, ctx);
  }

  buildD2(options: ArchitectureOptions): string {
    const scope = options.scope ?? '.';
    const depth = options.depth ?? 7;
    const maxNodes = options.maxNodes ?? 80;
    const entryPoint = options.entryPoint ?? '';
    const projectRoot = this.aggregator.getProjectRoot();

    const detection = this.detector.detect();

    switch (options.view) {
      case 'context':
      case 'container':
      case 'component':
      case 'code':
      case 'layered':
        return generateArchitectureD2(
          projectRoot,
          this.aggregator.getContext(),
          detection,
          { scope, depth, maxNodes }
        );
      case 'flow':
        return generateFlowD2(
          projectRoot,
          this.aggregator.getContext(),
          { entryPoint, depth, maxNodes }
        );
      case 'sequence':
        return generateSequenceD2(
          projectRoot,
          this.aggregator.getContext(),
          { entryPoint, depth, maxNodes }
        );
      default:
        return generateArchitectureD2(
          projectRoot,
          this.aggregator.getContext(),
          detection,
          { scope, depth, maxNodes }
        );
    }
  }
}

export function formatArchitectureOutput(
  d2Source: string,
  format: 'ascii' | 'd2' | 'svg' | 'png' | 'json'
): string {
  if (format === 'd2') return d2Source;
  if (format === 'json') return JSON.stringify({ d2: d2Source }, null, 2);
  return renderD2(d2Source, { format: format as D2OutputFormat });
}

export type * from './types';

export { AggregationContext } from './aggregator';
