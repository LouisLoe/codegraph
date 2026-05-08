/**
 * Zig Language Extractor
 *
 * References:
 * - tree-sitter-zig: https://github.com/tree-sitter/tree-sitter-zig
 * - Zig AST node types: https://github.com/tree-sitter/tree-sitter-zig/blob/master/src/node-types.json
 */

import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';

export const zigExtractor: LanguageExtractor = {
  // Zig uses function_declaration for all functions
  functionTypes: ['function_declaration'],

  // Zig doesn't have classes; structs are the main data structure
  classTypes: [],

  // Methods in Zig are functions inside struct blocks, but parsed as function_declaration
  methodTypes: ['function_declaration'],

  // Zig uses comptime duck typing, no interfaces
  interfaceTypes: [],

  // Zig structs: const MyStruct = struct { ... };
  structTypes: ['struct_declaration'],

  // Zig enums: const MyEnum = enum { ... };
  enumTypes: ['enum_declaration', 'union_declaration'],

  // Enum members are container_field in Zig
  enumMemberTypes: ['container_field', 'enum_member'],

  // Zig uses variable_declaration for type aliases (const MyType = ...)
  typeAliasTypes: ['variable_declaration'],

  // Zig imports use @import("module_name")
  importTypes: ['import_builtin'],

  // Function calls in Zig
  callTypes: ['call_expression'],

  // Variable declarations in Zig
  variableTypes: ['global_variable_declaration', 'local_variable_declaration', 'variable_declaration'],

  // Field name mappings
  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  returnField: 'return_type',

  /**
   * Extract function signature for Zig
   * Format: fn name(params) ReturnType { ... }
   */
  getSignature: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const params = getChildByField(node, 'parameters');
    if (!params) return undefined;

    let sig = getNodeText(params, source);

    // Look for return type - in Zig it's typically after the parameters
    // The return type is a type child node
    const returnType = node.namedChildren.find(
      c =>
        c.type === 'primitive_type' ||
        c.type === 'type_identifier' ||
        c.type === 'array_type' ||
        c.type === 'optional_type' ||
        c.type === 'error_union_type'
    );

    if (returnType) {
      sig += ' ' + getNodeText(returnType, source);
    }

    return sig;
  },

  /**
   * Get visibility for Zig declarations
   * Zig uses 'pub' keyword for public visibility
   */
  getVisibility: (node) => {
    // Check for 'pub' keyword at the start of the declaration
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return 'public';
      }
    }

    // In Zig, everything is private by default unless marked 'pub'
    return 'private';
  },

  /**
   * Check if a declaration is exported (public)
   */
  isExported: (node, _source) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return true;
      }
    }
    return false;
  },

  /**
   * Check if function is async
   * Note: Zig removed async/await in version 0.11, so this always returns false
   */
  isAsync: () => {
    return false;
  },

  /**
   * Check if declaration is static
   * Zig doesn't have a 'static' keyword, but module-level declarations are effectively static
   */
  isStatic: () => {
    return false;
  },

  /**
   * Check if variable is constant
   * Zig uses 'const' vs 'var'
   */
  isConst: (node) => {
    // Check for 'const' keyword
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === 'const') {
        return true;
      }
      if (child?.text === 'var') {
        return false;
      }
    }
    return false;
  },

  /**
   * Extract import information from @import builtin
   * Format: @import("module_name")
   */
  extractImport: (node, source) => {
    if (node.type !== 'import_builtin') return null;

    // @import takes a string literal argument
    const stringNode = node.namedChildren.find(
      c => c.type === 'interpreted_string_literal' || c.type === 'string_literal'
    );

    if (stringNode) {
      const importText = source.substring(node.startIndex, node.endIndex).trim();
      const moduleName = getNodeText(stringNode, source).replace(/['"]/g, '');
      return {
        moduleName,
        signature: importText,
      };
    }

    return null;
  },

  /**
   * Get receiver type for methods
   * In Zig, methods are functions with a self parameter: fn(self: *MyStruct) void
   */
  getReceiverType: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const params = getChildByField(node, 'parameters');
    if (!params || params.namedChildCount === 0) return undefined;

    // Check first parameter for 'self' pattern
    const firstParam = params.namedChild(0);
    if (!firstParam) return undefined;

    const nameNode = getChildByField(firstParam, 'name');
    if (nameNode) {
      const paramName = getNodeText(nameNode, source);
      // Common self parameter names: self, this, that
      if (paramName === 'self' || paramName === 'this') {
        // Look for type annotation
        const typeNode = firstParam.namedChildren.find(
          c =>
            c.type === 'pointer_type' ||
            c.type === 'type_identifier' ||
            c.type === 'primitive_type'
        );
        if (typeNode) {
          // Remove pointer asterisk if present
          let typeName = getNodeText(typeNode, source).replace(/^\*\s*/, '');
          return typeName;
        }
      }
    }

    return undefined;
  },

  /**
   * Resolve the body node for Zig declarations
   * Zig sometimes has different body structures
   */
  resolveBody: (node, bodyField) => {
    // Try to get body by field name first
    const body = getChildByField(node, bodyField);
    if (body) return body;

    // For struct/enum declarations, the body might be a block child
    if (
      node.type === 'struct_declaration' ||
      node.type === 'enum_declaration' ||
      node.type === 'union_declaration'
    ) {
      return node.namedChildren.find(c => c.type === 'block') ?? null;
    }

    // For function declarations, look for block
    if (node.type === 'function_declaration') {
      return node.namedChildren.find(c => c.type === 'block') ?? null;
    }

    return null;
  },
};
