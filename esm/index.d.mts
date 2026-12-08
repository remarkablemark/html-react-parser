import type { domToReact, HTMLReactParserOptions } from '../lib/index.js';

export * from '../lib/index.js';

declare function HTMLReactParser(
  html: string,
  options?: HTMLReactParserOptions,
): ReturnType<typeof domToReact>;

export default HTMLReactParser;
