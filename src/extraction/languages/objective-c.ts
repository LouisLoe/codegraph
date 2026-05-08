/**
 * Objective-C Language Extractor
 *
 * Covers both .m (Objective-C) and .mm (Objective-C++) files.
 *
 * References:
 * - tree-sitter-objc: https://github.com/tree-sitter/tree-sitter-objc
 * - Objective-C uses C grammar as base with Objective-C specific extensions
 */

import { getNodeText, getChildByField } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';

export const objectiveCExtractor: LanguageExtractor = {
  // C-style function definitions
  functionTypes: ['function_definition'],

  // Objective-C classes: @interface MyClass : SuperClass
  classTypes: [
    'class_declaration',           // @interface / @implementation
    'category_declaration',        // @interface Class (Category)
    'class_extension',             // @interface Class ()
  ],

  // Objective-C methods: - (void)methodName { ... } or + (void)classMethod { ... }
  methodTypes: ['method_declaration', 'method_definition', 'classmethod_declaration', 'classmethod_definition'],

  // Objective-C protocols: @protocol MyProtocol
  interfaceTypes: ['protocol_declaration'],

  // C-style structs
  structTypes: ['struct_declaration'],

  // C-style enums and Objective-C NS_ENUM macros
  enumTypes: ['enum_declaration'],

  // Enum members
  enumMemberTypes: ['enumerator'],

  // typedef declarations for both C and Objective-C
  typeAliasTypes: ['type_definition', 'typedef_declaration'],

  // Objective-C imports: #import <...> or #import "..."
  importTypes: ['import_declaration', 'preproc_include'],

  // Objective-C message sends: [obj methodName]
  callTypes: ['message_expression', 'call_expression'],

  // Objective-C properties: @property (nonatomic, strong) NSString *name;
  variableTypes: ['property_declaration', 'variable_declaration'],

  // Objective-C properties are special
  propertyTypes: ['property_declaration'],

  // Field name mappings
  nameField: 'name',
  bodyField: 'body',
  paramsField: 'parameters',

  /**
   * Extract method/function signature for Objective-C
   * Methods: - (ReturnType)methodName:(ParamType)paramName
   * Functions: ReturnType functionName(ParamType paramName)
   */
  getSignature: (node, source) => {
    // Objective-C method
    if (
      node.type === 'method_declaration' ||
      node.type === 'method_definition' ||
      node.type === 'classmethod_declaration' ||
      node.type === 'classmethod_definition'
    ) {
      // Look for the method selector (name)
      const selector = getChildByField(node, 'selector');
      if (!selector) return undefined;

      // Look for return type - it's in the method_type child
      const methodType = node.namedChildren.find(c => c.type === 'method_type');
      let returnTypeStr = '';
      if (methodType) {
        const typeNode = methodType.namedChildren.find(
          c => c.type === 'type_identifier' || c.type === 'primitive_type' || c.type === 'pointer_type'
        );
        if (typeNode) {
          returnTypeStr = '(' + getNodeText(typeNode, source) + ')';
        }
      }

      const selectorText = getNodeText(selector, source);
      return returnTypeStr + ' ' + selectorText;
    }

    // C-style function
    if (node.type === 'function_definition') {
      const params = getChildByField(node, 'parameters');
      if (!params) return undefined;

      let sig = getNodeText(params, source);

      // Look for return type
      const returnType = node.namedChildren.find(
        c =>
          c.type === 'primitive_type' ||
          c.type === 'type_identifier' ||
          c.type === 'pointer_type' ||
          c.type === 'struct_specifier'
      );

      if (returnType) {
        sig = getNodeText(returnType, source) + ' ' + sig;
      }

      return sig;
    }

    return undefined;
  },

  /**
   * Get visibility for Objective-C declarations
   * Objective-C doesn't have traditional visibility modifiers
   * Methods are public by default (interface declares them)
   */
  getVisibility: (node) => {
    // Check for @public, @private, @protected, @package directives
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'access_specifier') {
        const text = child.text;
        if (text.includes('public')) return 'public';
        if (text.includes('private')) return 'private';
        if (text.includes('protected')) return 'protected';
        if (text.includes('package')) return 'internal';
      }
    }

    // Check for class methods (+) vs instance methods (-)
    if (
      node.type === 'method_definition' ||
      node.type === 'method_declaration'
    ) {
      // Instance methods are effectively public when in @interface
      return 'public';
    }

    if (
      node.type === 'classmethod_definition' ||
      node.type === 'classmethod_declaration'
    ) {
      // Class methods are also public by default
      return 'public';
    }

    return undefined;
  },

  /**
   * Check if method is static (class method)
   * In Objective-C, + methods are class methods (static)
   * - methods are instance methods
   */
  isStatic: (node) => {
    return (
      node.type === 'classmethod_definition' || node.type === 'classmethod_declaration'
    );
  },

  /**
   * Check if declaration is async
   * Objective-C doesn't have built-in async/await (until recent versions with async/await keywords)
   */
  isAsync: (node) => {
    // Modern Objective-C may have async keyword
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (
        child?.type === 'method_attribute' ||
        child?.type === 'attribute_specifier'
      ) {
        if (child.text.includes('async')) {
          return true;
        }
      }
    }
    return false;
  },

  /**
   * Check if variable is constant
   * const keyword in C/Objective-C
   */
  isConst: (node) => {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === 'const') {
        return true;
      }
    }
    return false;
  },

  /**
   * Classify a class-like node type
   * Objective-C class_declaration can represent classes, categories, extensions
   */
  classifyClassNode: (node) => {
    // Check for category or extension
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === 'category') {
        // It's a category or extension
        // Categories have names, extensions have empty ()
        return 'class'; // Still treated as a class node
      }
    }

    // Check for @implementation vs @interface
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.text === '@implementation') {
        // Implementation - still a class
        return 'class';
      }
      if (child?.text === '@interface') {
        return 'class';
      }
    }

    return 'class';
  },

  /**
   * Extract import information
   * Handles both #import and @import (modules)
   */
  extractImport: (node, source) => {
    // #import "file.h" or #import <file.h>
    if (node.type === 'import_declaration' || node.type === 'preproc_include') {
      const importText = source.substring(node.startIndex, node.endIndex).trim();

      // Find the path string
      const pathNode = node.namedChildren.find(
        c =>
          c.type === 'string_literal' ||
          c.type === 'system_lib_string' ||  // <...>
          c.type === 'raw_string_literal'
      );

      if (pathNode) {
        const moduleName = getNodeText(pathNode, source).replace(/[<">]/g, '');
        return {
          moduleName,
          signature: importText,
        };
      }
    }

    return null;
  },

  /**
   * Extract bare method calls (Objective-C message sends without standard call syntax)
   * [obj methodName] is a message_expression but needs special handling
   */
  extractBareCall: (node, source) => {
    if (node.type === 'message_expression') {
      // Get the receiver
      const receiver = node.namedChildren.find(
        c =>
          c.type === 'identifier' ||
          c.type === 'self' ||
          c.type === 'super' ||
          c.type === 'message_expression' // chained messages
      );

      // Get the selector
      const selector = node.namedChildren.find(c => c.type === 'selector');

      if (receiver && selector) {
        return `${getNodeText(receiver, source)} ${getNodeText(selector, source)}`;
      }
    }

    return undefined;
  },
};

// Objective-C++ uses the same extractor with additional C++ handling
// For now, we use the same extractor as Objective-C
export const objectiveCppExtractor = objectiveCExtractor;
