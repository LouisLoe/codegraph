/**
 * Zig Language Extractor
 *
 * References:
 * - tree-sitter-wasms (WASM grammar used at runtime):
 *   node_modules/tree-sitter-wasms/out/tree-sitter-zig.wasm
 * - The WASM grammar uses conventional node type names:
 *   function_declaration, call_expression, struct_declaration, enum_declaration,
 *   variable_declaration, builtin_function, field_expression, container_field, etc.
 * - NOTE: maxxnino/tree-sitter-zig (archived) uses completely different node names
 *   (SuffixExpr, FieldOrFnCall, FnProto, etc.) — do NOT reference that grammar.
 *
 * Key Zig AST quirks (WASM grammar):
 * - struct_declaration / enum_declaration have NO 'body' field name; children are direct
 * - function_declaration's 'parameters' has NO field name; must use namedChildren
 * - @import parses as builtin_function (not import_builtin)
 * - Method calls use field_expression with 'object' and 'member' fields
 */

import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';
import type { Node as SyntaxNode } from 'web-tree-sitter';

function summarizeInitializer(node: SyntaxNode, source: string): string | undefined {
  const text = getNodeText(node, source);
  const eqIndex = text.indexOf('=');
  if (eqIndex < 0) return undefined;

  const init = text.slice(eqIndex + 1).replace(/[;\s]+$/g, '').trim();
  if (!init) return undefined;
  const summary = init.slice(0, 100);
  return `= ${summary}${init.length > 100 ? '...' : ''}`;
}

export const zigExtractor: LanguageExtractor = {
  functionTypes: ['function_declaration'],

  classTypes: [],

  methodTypes: ['function_declaration'],

  interfaceTypes: [],

  structTypes: ['struct_declaration'],

  enumTypes: ['enum_declaration', 'union_declaration'],

  enumMemberTypes: ['container_field'],

  typeAliasTypes: ['variable_declaration'],

  importTypes: ['builtin_function'],

  callTypes: ['call_expression'],

  variableTypes: ['variable_declaration'],

  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',
  returnField: 'return_type',

  getSignature: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const params = getChildByField(node, 'parameters')
      ?? node.namedChildren.find(c => c.type === 'parameters');
    if (!params) return undefined;

    let sig = getNodeText(params, source);

    const returnType = node.namedChildren.find(
      c =>
        c.type === 'builtin_type' ||
        c.type === 'type_identifier' ||
        c.type === 'pointer_type' ||
        c.type === 'array_type' ||
        c.type === 'optional_type' ||
        c.type === 'error_union_type'
    );

    if (returnType) {
      sig += ' ' + getNodeText(returnType, source);
    }

    return sig;
  },

  getVisibility: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return 'public';
      }
    }
    return 'private';
  },

  isExported: (node, _source) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'visibility_modifier' || child?.text === 'pub') {
        return true;
      }
    }
    return false;
  },

  isAsync: () => false,

  isStatic: () => false,

  isConst: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === 'const') return true;
      if (child?.text === 'var') return false;
    }
    return false;
  },

  extractVariables: (node, source) => {
    if (node.type !== 'variable_declaration') return [];

    const nameNode = node.namedChildren.find(c => c.type === 'identifier');
    if (!nameNode) return [];

    const isConst = zigExtractor.isConst?.(node) ?? false;
    return [{
      name: getNodeText(nameNode, source),
      kind: isConst ? 'local_const' : 'local_variable',
      signature: summarizeInitializer(node, source),
      positionNode: nameNode,
    }];
  },

  extractImport: (node, source) => {
    if (node.type !== 'builtin_function') return null;

    const builtinId = node.namedChildren.find(c => c.type === 'builtin_identifier');
    if (!builtinId) return null;
    const name = builtinId.text;
    if (name !== '@import') return null;

    const args = node.namedChildren.find(c => c.type === 'arguments');
    if (!args) return null;
    const stringNode = args.namedChildren.find(
      c => c.type === 'string' || c.type === 'string_literal'
    );
    if (stringNode) {
      const importText = source.substring(node.startIndex, node.endIndex).trim();
      const content = stringNode.namedChildren.find(c => c.type === 'string_content');
      const moduleName = content
        ? getNodeText(content, source)
        : getNodeText(stringNode, source).replace(/['"]/g, '');
      return { moduleName, signature: importText };
    }

    return null;
  },

  resolveTypeAliasKind: (node, _source) => {
    if (node.type !== 'variable_declaration') return undefined;

    for (let i = 0; i < node.namedChildCount; i++) {
      const child = node.namedChild(i);
      if (!child) continue;
      if (child.type === 'struct_declaration') return 'struct';
      if (child.type === 'enum_declaration') return 'enum';
      if (child.type === 'union_declaration') return 'struct';
    }
    return undefined;
  },

  getReceiverType: (node, source) => {
    if (node.type !== 'function_declaration') return undefined;

    const parent = node.parent;
    if (parent?.type !== 'struct_declaration') return undefined;

    const varDecl = parent.parent;
    if (varDecl?.type !== 'variable_declaration') return undefined;

    const nameNode = varDecl.namedChildren.find(c => c.type === 'identifier');
    if (nameNode) {
      return getNodeText(nameNode, source);
    }

    return undefined;
  },

  resolveBody: (node, bodyField) => {
    const body = getChildByField(node, bodyField);
    if (body) return body;

    if (
      node.type === 'struct_declaration' ||
      node.type === 'enum_declaration' ||
      node.type === 'union_declaration'
    ) {
      return node;
    }

    if (node.type === 'function_declaration') {
      return node.namedChildren.find(c => c.type === 'block') ?? null;
    }

    return null;
  },
};
