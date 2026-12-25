/* eslint-disable @typescript-eslint/no-unsafe-enum-comparison */

import {
  Comment as DomHandlerComment,
  Element as DomHandlerElement,
  Text as DomHandlerText,
} from 'domhandler';
import type { DOMNode, Element, Text } from 'html-dom-parser';
import type { JSX } from 'react';
import { cloneElement, createElement, isValidElement } from 'react';

import type { Props } from './attributes-to-props';
import attributesToProps from './attributes-to-props';
import type { HTMLReactParserOptions } from './types';
import {
  canTextBeChildOfNode,
  isCustomComponent,
  PRESERVE_CUSTOM_ATTRIBUTES,
  returnFirstArg,
  setStyleProp,
} from './utilities';

const React = {
  cloneElement,
  createElement,
  isValidElement,
} as const;

const TEXT_ELEMENTS = new Set(['script', 'style', 'title']);

/**
 * Converts DOM nodes to JSX element(s).
 *
 * @param nodes - DOM nodes.
 * @param options - Options.
 * @returns - String or JSX element(s).
 */
export default function domToReact(
  nodes: DOMNode[],
  options: HTMLReactParserOptions = {},
): string | JSX.Element | JSX.Element[] {
  const reactElements: JSX.Element[] = [];

  const hasReplace = typeof options.replace === 'function';
  const transform = options.transform ?? returnFirstArg;
  const { cloneElement, createElement, isValidElement } =
    options.library ?? React;

  const nodesLength = nodes.length;

  normalizeDOMNodes(nodes);

  for (let index = 0; index < nodesLength; index++) {
    const node = nodes[index];

    // replace with custom React element (if present)
    if (hasReplace) {
      let replaceElement = options.replace?.(node, index) as JSX.Element;

      if (isValidElement(replaceElement)) {
        // set "key" prop for sibling elements
        // https://react.dev/learn/rendering-lists#rules-of-keys
        if (nodesLength > 1) {
          replaceElement = cloneElement(replaceElement, {
            key: replaceElement.key ?? index,
          });
        }

        reactElements.push(
          transform(replaceElement, node, index) as JSX.Element,
        );

        continue;
      }
    }

    // CDATA section (only parsed on the server with `htmlparser2` option `xmlMode`
    // or `recognizeCDATA`) is text
    if (node.type === 'text' || isCDATA(node)) {
      const text = getRawText([node]);
      const isWhitespace = !text.trim().length;

      // We have a whitespace node that can't be nested in its parent
      // so skip it
      if (
        isWhitespace &&
        node.parent &&
        !canTextBeChildOfNode(node.parent as Element)
      ) {
        continue;
      }

      // Trim is enabled and we have a whitespace node
      // so skip it
      if (options.trim && isWhitespace) {
        continue;
      }

      // We have a text node that's not whitespace and it can be nested
      // in its parent so add it to the results
      reactElements.push(transform(text, node, index) as JSX.Element);
      continue;
    }

    const element = node as Element;
    let props: Props = {};

    if (skipAttributesToProps(element)) {
      setStyleProp(element.attribs.style, element.attribs);
      props = element.attribs;
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    } else if (element.attribs) {
      props = attributesToProps(element.attribs, element.name);
    }

    let children: ReturnType<typeof domToReact> | undefined;

    switch (node.type) {
      case 'script':
      case 'style':
        // prevent text in <script> or <style> from being escaped
        // https://react.dev/reference/react-dom/components/common#dangerously-setting-the-inner-html
        if (node.children[0]) {
          props.dangerouslySetInnerHTML = {
            __html: getRawText(node.children as DOMNode[]),
          };
        }
        break;

      case 'tag':
        // setting textarea value in children is an antipattern in React
        // https://react.dev/reference/react-dom/components/textarea#caveats
        if (node.name === 'textarea' && node.children[0]) {
          props.defaultValue = getRawText(node.children as DOMNode[]);
        } else if (
          TEXT_ELEMENTS.has(node.name) &&
          (node.children as DOMNode[]).some(isCDATA)
        ) {
          // React only supports a single text child in these elements
          children = getRawText(node.children as DOMNode[]);
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        } else if (node.children?.length) {
          // continue recursion of creating React elements (if applicable)
          children = domToReact(node.children as Text[], options);
        }
        break;

      // skip all other cases (e.g., comment)
      default:
        continue;
    }

    // set "key" prop for sibling elements
    // https://react.dev/learn/rendering-lists#rules-of-keys
    if (nodesLength > 1) {
      props.key = index;
    }

    reactElements.push(
      transform(
        createElement(node.name, props, children),
        node,
        index,
      ) as JSX.Element,
    );
  }

  return reactElements.length === 1 ? reactElements[0] : reactElements;
}

function normalizeDOMNodes(nodes: DOMNode[]): void {
  for (const node of nodes) {
    switch (node.type) {
      case 'tag':
      case 'script':
      case 'style':
        Object.setPrototypeOf(node, DomHandlerElement.prototype);
        normalizeDOMNodes(node.children as DOMNode[]);
        break;
      case 'text':
        Object.setPrototypeOf(node, DomHandlerText.prototype);
        break;
      case 'comment':
        Object.setPrototypeOf(node, DomHandlerComment.prototype);
        break;
    }
  }
}

/**
 * Determines whether DOM element attributes should be transformed to props.
 * Web Components should not have their attributes transformed except for `style`.
 *
 * @param node - Element node.
 * @returns - Whether the node attributes should be converted to props.
 */
function skipAttributesToProps(node: Element): boolean {
  return (
    PRESERVE_CUSTOM_ATTRIBUTES &&
    node.type === 'tag' &&
    isCustomComponent(node.name, node.attribs)
  );
}

/**
 * Checks whether the node is a CDATA section.
 *
 * @param node - DOM node.
 * @returns - Whether the node is a CDATA section.
 */
function isCDATA(node: DOMNode): boolean {
  return (node.type as string) === 'cdata';
}

/**
 * Gets the text of nodes (e.g., the children of `<style>`). The text can be split
 * into multiple nodes when there's a CDATA section.
 *
 * @param nodes - DOM nodes.
 * @returns - Text.
 */
function getRawText(nodes: DOMNode[]): string {
  if (!nodes.some(isCDATA)) {
    return (nodes[0] as Text).data;
  }

  return nodes
    .map((node) => {
      if (isCDATA(node)) {
        return ((node as Element).children as Text[])
          .map(({ data }) => data)
          .join('');
      }
      return node.type === 'text' ? node.data : '';
    })
    .join('');
}
