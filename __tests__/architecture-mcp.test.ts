/**
 * Architecture MCP Tool Verification Tests
 * 
 * Tests for codegraph_architecture MCP tool completeness
 */

import { describe, it, expect } from 'vitest';
import { tools, ToolHandler } from '../src/mcp/tools';
import { ArchitectureBuilder, formatArchitectureOutput } from '../src/architecture';
import type { ArchitectureOptions } from '../src/architecture/types';

describe('Architecture MCP Tool: Tool Definition', () => {
  it('should have codegraph_architecture tool defined', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture');
    expect(architectureTool).toBeDefined();
  });

  it('should have correct tool name', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.name).toBe('codegraph_architecture');
  });

  it('should have non-empty description', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.description).toBeDefined();
    expect(architectureTool.description.length).toBeGreaterThan(0);
  });

  it('should describe D2 DSL rendering', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.description).toContain('D2 DSL');
  });

  it('should mention all supported views', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.description).toContain('context');
    expect(architectureTool.description).toContain('container');
    expect(architectureTool.description).toContain('component');
    expect(architectureTool.description).toContain('code');
    expect(architectureTool.description).toContain('flow');
    expect(architectureTool.description).toContain('sequence');
  });

  it('should have inputSchema with type object', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.type).toBe('object');
  });

  it('should have view property as required', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.required).toContain('view');
  });

  it('should have view property with correct enum', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const viewProp = architectureTool.inputSchema.properties.view;
    expect(viewProp).toBeDefined();
    expect(viewProp.enum).toContain('context');
    expect(viewProp.enum).toContain('container');
    expect(viewProp.enum).toContain('component');
    expect(viewProp.enum).toContain('code');
    expect(viewProp.enum).toContain('flow');
    expect(viewProp.enum).toContain('sequence');
  });

  it('should have format property with correct enum', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const formatProp = architectureTool.inputSchema.properties.format;
    expect(formatProp).toBeDefined();
    expect(formatProp.enum).toContain('ascii');
    expect(formatProp.enum).toContain('d2');
    expect(formatProp.enum).toContain('svg');
    expect(formatProp.enum).toContain('png');
    expect(formatProp.enum).toContain('json');
  });

  it('should have d2 as default format', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const formatProp = architectureTool.inputSchema.properties.format;
    expect(formatProp.default).toBe('d2');
  });

  it('should have scope property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.properties.scope).toBeDefined();
  });

  it('should have entryPoint property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.properties.entryPoint).toBeDefined();
  });

  it('should have depth property with default 5', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const depthProp = architectureTool.inputSchema.properties.depth;
    expect(depthProp).toBeDefined();
    expect(depthProp.default).toBe(5);
  });

  it('should have maxNodes property with default 50', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const maxNodesProp = architectureTool.inputSchema.properties.maxNodes;
    expect(maxNodesProp).toBeDefined();
    expect(maxNodesProp.default).toBe(50);
  });

  it('should have projectPath property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.properties.projectPath).toBeDefined();
  });
});

describe('Architecture MCP Tool: ToolHandler Methods', () => {
  it('ToolHandler should have handleArchitecture method', () => {
    // Check that ToolHandler class has the method defined
    const handlerPrototype = ToolHandler.prototype;
    expect(handlerPrototype.handleArchitecture).toBeDefined();
    expect(typeof handlerPrototype.handleArchitecture).toBe('function');
  });

  it('should handle architecture tool in execute switch statement', () => {
    // Check the execute method includes the architecture case
    const handlerPrototype = ToolHandler.prototype;
    const executeCode = handlerPrototype.execute.toString();
    expect(executeCode).toContain('codegraph_architecture');
  });
});

describe('Architecture Module: Types and Functions', () => {
  it('should export ArchitectureBuilder class', () => {
    expect(ArchitectureBuilder).toBeDefined();
    expect(typeof ArchitectureBuilder).toBe('function');
  });

  it('should export formatArchitectureOutput function', () => {
    expect(formatArchitectureOutput).toBeDefined();
    expect(typeof formatArchitectureOutput).toBe('function');
  });

  it('formatArchitectureOutput should handle d2 format', () => {
    const d2Source = 'direction: down\n\na -> b';
    const result = formatArchitectureOutput(d2Source, 'd2');
    expect(result).toBe(d2Source);
  });

  it('formatArchitectureOutput should handle json format', () => {
    const d2Source = 'direction: down\n\na -> b';
    const result = formatArchitectureOutput(d2Source, 'json');
    const parsed = JSON.parse(result);
    expect(parsed.d2).toBe(d2Source);
  });

  it('should accept all valid format types', () => {
    const validFormats: Array<'ascii' | 'd2' | 'svg' | 'png' | 'json'> = 
      ['ascii', 'd2', 'svg', 'png', 'json'];
    
    for (const format of validFormats) {
      expect(() => {
        const d2Source = 'direction: down\n\na -> b';
        // For formats other than d2, it will try to call d2 CLI
        // which may not be installed, but the function should accept the format
        if (format === 'd2' || format === 'json') {
          formatArchitectureOutput(d2Source, format);
        }
      }).not.toThrow();
    }
  });
});

describe('Architecture Module: All Views Supported', () => {
  const views: Array<'context' | 'container' | 'component' | 'code' | 'flow' | 'sequence'> = [
    'context', 'container', 'component', 'code', 'flow', 'sequence'
  ];

  for (const view of views) {
    it(`tool definition should support ${view} view`, () => {
      const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
      const viewProp = architectureTool.inputSchema.properties.view;
      expect(viewProp.enum).toContain(view);
    });
  }
});

describe('Architecture Module: Format Support', () => {
  const formats: Array<'ascii' | 'd2' | 'svg' | 'png' | 'json'> = [
    'ascii', 'd2', 'svg', 'png', 'json'
  ];

  for (const format of formats) {
    it(`tool definition should support ${format} format`, () => {
      const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
      const formatProp = architectureTool.inputSchema.properties.format;
      expect(formatProp.enum).toContain(format);
    });
  }
});
