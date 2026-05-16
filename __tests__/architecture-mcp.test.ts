/**
 * Architecture MCP Tool Verification Tests
 * 
 * Tests for codegraph_architecture, codegraph_flow, codegraph_sequence MCP tools
 */

import { describe, it, expect } from 'vitest';
import { tools, ToolHandler } from '../src/mcp/tools';
import { ArchitectureModelBuilder } from '../src/architecture';

describe('Architecture MCP Tool: Tool Definitions', () => {
  it('should have codegraph_architecture tool defined', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture');
    expect(architectureTool).toBeDefined();
  });

  it('codegraph_architecture should have correct tool name', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.name).toBe('codegraph_architecture');
  });

  it('codegraph_architecture should have non-empty description', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.description).toBeDefined();
    expect(architectureTool.description.length).toBeGreaterThan(0);
  });

  it('codegraph_architecture should have inputSchema with type object', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.type).toBe('object');
  });

  it('codegraph_architecture should have format property with correct enum', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const formatProp = architectureTool.inputSchema.properties.format;
    expect(formatProp).toBeDefined();
    expect(formatProp.enum).toContain('ascii');
    expect(formatProp.enum).toContain('d2');
    expect(formatProp.enum).toContain('svg');
    expect(formatProp.enum).toContain('png');
    expect(formatProp.enum).toContain('json');
  });

  it('codegraph_architecture should have d2 as default format', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const formatProp = architectureTool.inputSchema.properties.format;
    expect(formatProp.default).toBe('d2');
  });

  it('codegraph_architecture should have scope property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.properties.scope).toBeDefined();
  });

  it('codegraph_architecture should have maxNodes property with default 50', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const maxNodesProp = architectureTool.inputSchema.properties.maxNodes;
    expect(maxNodesProp).toBeDefined();
    expect(maxNodesProp.default).toBe(50);
  });

  it('codegraph_architecture should have maxDepth property with default 2', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const maxDepthProp = architectureTool.inputSchema.properties.maxDepth;
    expect(maxDepthProp).toBeDefined();
    expect(maxDepthProp.default).toBe(2);
  });

  it('codegraph_architecture should have symbols property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    const symbolsProp = architectureTool.inputSchema.properties.symbols;
    expect(symbolsProp).toBeDefined();
    expect(symbolsProp.enum).toContain('none');
    expect(symbolsProp.enum).toContain('important');
    expect(symbolsProp.enum).toContain('all');
  });

  it('codegraph_architecture should have projectPath property', () => {
    const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
    expect(architectureTool.inputSchema.properties.projectPath).toBeDefined();
  });

  it('should have codegraph_flow tool defined', () => {
    const flowTool = tools.find(t => t.name === 'codegraph_flow');
    expect(flowTool).toBeDefined();
  });

  it('codegraph_flow should have entryPoint as required', () => {
    const flowTool = tools.find(t => t.name === 'codegraph_flow')!;
    expect(flowTool.inputSchema.required).toContain('entryPoint');
  });

  it('codegraph_flow should have maxDepth with default 5', () => {
    const flowTool = tools.find(t => t.name === 'codegraph_flow')!;
    expect(flowTool.inputSchema.properties.maxDepth).toBeDefined();
    expect(flowTool.inputSchema.properties.maxDepth.default).toBe(5);
  });

  it('codegraph_flow should have maxNodes with default 50', () => {
    const flowTool = tools.find(t => t.name === 'codegraph_flow')!;
    expect(flowTool.inputSchema.properties.maxNodes).toBeDefined();
    expect(flowTool.inputSchema.properties.maxNodes.default).toBe(50);
  });

  it('should have codegraph_sequence tool defined', () => {
    const sequenceTool = tools.find(t => t.name === 'codegraph_sequence');
    expect(sequenceTool).toBeDefined();
  });

  it('codegraph_sequence should have entryPoint as required', () => {
    const sequenceTool = tools.find(t => t.name === 'codegraph_sequence')!;
    expect(sequenceTool.inputSchema.required).toContain('entryPoint');
  });
});

describe('Architecture MCP Tool: ToolHandler Methods', () => {
  it('ToolHandler should have handleArchitecture method', () => {
    const handlerPrototype = ToolHandler.prototype;
    expect(handlerPrototype.handleArchitecture).toBeDefined();
    expect(typeof handlerPrototype.handleArchitecture).toBe('function');
  });

  it('ToolHandler should have handleFlow method', () => {
    const handlerPrototype = ToolHandler.prototype;
    expect(handlerPrototype.handleFlow).toBeDefined();
    expect(typeof handlerPrototype.handleFlow).toBe('function');
  });

  it('ToolHandler should have handleSequence method', () => {
    const handlerPrototype = ToolHandler.prototype;
    expect(handlerPrototype.handleSequence).toBeDefined();
    expect(typeof handlerPrototype.handleSequence).toBe('function');
  });

  it('should handle architecture tools in execute switch statement', () => {
    const handlerPrototype = ToolHandler.prototype;
    const executeCode = handlerPrototype.execute.toString();
    expect(executeCode).toContain('codegraph_architecture');
    expect(executeCode).toContain('codegraph_flow');
    expect(executeCode).toContain('codegraph_sequence');
  });
});

describe('Architecture Module: Types and Functions', () => {
  it('should export ArchitectureModelBuilder class', () => {
    expect(ArchitectureModelBuilder).toBeDefined();
    expect(typeof ArchitectureModelBuilder).toBe('function');
  });
});

describe('Architecture Module: Format Support', () => {
  const formats: Array<'ascii' | 'd2' | 'svg' | 'png' | 'json'> = [
    'ascii', 'd2', 'svg', 'png', 'json'
  ];

  for (const format of formats) {
    it(`codegraph_architecture tool definition should support ${format} format`, () => {
      const architectureTool = tools.find(t => t.name === 'codegraph_architecture')!;
      const formatProp = architectureTool.inputSchema.properties.format;
      expect(formatProp.enum).toContain(format);
    });
  }
});
