import * as domhandler from 'domhandler';
import type { Element } from 'html-dom-parser';

import * as HTMLReactParser from '../src';
import parse from '../src';
import { html, svg } from './data';
import { render } from './helpers';

describe('module', () => {
  it('exports default', () => {
    expect(parse).toBeInstanceOf(Function);
  });

  it.each(['default', 'attributesToProps', 'domToReact', 'htmlToDOM'] as const)(
    'exports %s',
    (key) => {
      expect(HTMLReactParser[key]).toBeInstanceOf(Function);
    },
  );

  it.each(['Comment', 'Element', 'ProcessingInstruction', 'Text'] as const)(
    'exports %s',
    (key) => {
      expect(HTMLReactParser[key]).toBeInstanceOf(Function);
      expect(HTMLReactParser[key]).toBe(
        domhandler[key as keyof typeof domhandler],
      );
    },
  );
});

describe('HTMLReactParser', () => {
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  it.each([undefined, null, {}, [], true, false, 0, 1, () => {}, new Date()])(
    'throws error for value: %s',
    (value) => {
      expect(() => {
        parse(value as string);
      }).toThrow(TypeError);
    },
  );

  it('parses empty string to empty array', () => {
    expect(parse('')).toEqual([]);
  });

  it.each(['a', 'text'])('parses string', (text) => {
    expect(parse(text)).toBe(text);
  });

  it.each(['\n', '\r', '\n\r', 'foo\nbar', 'foo\rbar', 'foo\n\rbar\r'])(
    'parses string with newlines %s',
    (text) => {
      expect(parse(text)).toBe(text);
    },
  );

  it.each([
    '\n<br>',
    '<br>\r',
    '\n<br>\r',
    '<p>foo\nbar\r</p>',
    '<p>foo</p>\rbar',
    'foo<p>\n\rbar</p>\r',
  ])('parses HTML with newlines', (html) => {
    expect(parse(html)).toMatchSnapshot();
  });

  it.each([
    '<div dangerouslySetInnerHTML="<b>x</b>"></div>',
    '<div dangerouslySetInnerHTML="<b>x</b>">foo</div>',
  ])('skips attribute dangerouslySetInnerHTML', (html) => {
    expect(() => render(parse(html) as React.ReactElement)).not.toThrow();
    expect(render(parse(html) as React.ReactElement)).not.toContain('<b>');
  });

  it.each([
    // credentialless
    '<iframe credentialless></iframe>',

    // inert
    '<div inert><button>Inactive button</button></div>',

    // popover
    '<div popover="manual">Menu</div>',
    '<div popover>Popover content</div>',
  ])('parses HTML with attribute: %s', (html) => {
    expect(render(parse(html) as React.ReactElement)).toMatchSnapshot();
  });

  it('parses single HTML element', () => {
    expect(parse(html.single)).toMatchSnapshot();
  });

  it('parses single HTML element with comment', () => {
    // comment should be ignored
    expect(parse(html.single + html.comment)).toMatchSnapshot();
  });

  it('parses multiple HTML elements', () => {
    expect(parse(html.multiple)).toMatchSnapshot();
  });

  it('parses complex HTML with doctype', () => {
    expect(parse(html.doctype + html.complex)).toMatchSnapshot();
  });

  it('parses empty <script>', () => {
    expect(parse('<script></script>')).toMatchSnapshot();
  });

  it('parses empty <style>', () => {
    expect(parse('<style></style>')).toMatchSnapshot();
  });

  it('parses form', () => {
    expect(parse(html.form)).toMatchSnapshot();
  });

  it('parses list', () => {
    expect(parse(html.list)).toMatchSnapshot();
  });

  it('parses template', () => {
    expect(parse(html.template)).toMatchSnapshot();
  });

  it('parses SVG', () => {
    expect(parse(svg.complex)).toMatchSnapshot();
  });

  it('decodes HTML entities', () => {
    const encodedEntities = 'asdf &amp; &yuml; &uuml; &apos;';
    const decodedEntities = "asdf & ÿ ü '";
    const reactElement = parse(
      '<i>' + encodedEntities + '</i>',
    ) as React.JSX.Element;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    expect(reactElement.props.children).toBe(decodedEntities);
  });

  it('escapes tags inside of <title>', () => {
    expect(parse(html.title)).toMatchSnapshot();
  });
});

describe('replace option', () => {
  it('provides DOM elements that are instances of the exported Element', () => {
    const checks: boolean[] = [];

    parse('<p>Hello <strong>world</strong></p><br />', {
      replace(domNode) {
        if (
          domNode instanceof HTMLReactParser.Element &&
          domNode.name === 'p'
        ) {
          const [text, strong] = domNode.children;

          checks.push(domhandler.isText(text));
          checks.push(strong instanceof HTMLReactParser.Element);
          checks.push(domNode.next instanceof HTMLReactParser.Element);
        }
      },
    });

    expect(checks).toEqual([true, true, true]);
  });

  it('provides text and comment nodes that are instances of the exported classes', () => {
    const checks: boolean[] = [];

    parse('Hello <strong>world</strong><!--note-->', {
      replace(domNode) {
        if (
          domNode instanceof HTMLReactParser.Text &&
          domNode.data === 'Hello '
        ) {
          checks.push(true);
        }

        if (
          domNode instanceof HTMLReactParser.Element &&
          domNode.name === 'strong'
        ) {
          const [text] = domNode.children;
          checks.push(text instanceof HTMLReactParser.Text);
        }

        if (
          domNode instanceof HTMLReactParser.Comment &&
          domNode.data === 'note'
        ) {
          checks.push(true);
        }
      },
    });

    expect(checks).toEqual([true, true, true]);
  });

  it('replaces the element if a valid React element is returned', () => {
    expect(
      parse(html.complex, {
        replace(domNode) {
          if ((domNode as Element).name === 'title') {
            return <title>Replaced Title</title>;
          }
        },
      }),
    ).toMatchSnapshot();
  });

  it('does not replace the element if an invalid React element is returned', () => {
    expect(
      parse(html.complex, {
        replace(domNode) {
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
          if ((domNode as Element).attribs?.id === 'header') {
            return {
              type: 'h1',
              props: { children: 'Heading' },
            };
          }
        },
      }),
    ).toMatchSnapshot();
  });
});

describe('library option', () => {
  it('converts with Preact instead of React', async () => {
    const Preact = await import('preact');
    const React = await import('react');

    const parsedElement = parse(html.single, { library: Preact });
    const preactElement = Preact.createElement('p', {}, 'foo');

    expect(React.isValidElement(parsedElement)).toBe(false);
    expect(Preact.isValidElement(parsedElement)).toBe(true);

    // remove `__v` key since it's causing test equality to fail
    // @ts-expect-error Property '__v' does not exist on type 'string | Element | Element[]'. Property '__v' does not exist on type 'string'.
    delete parsedElement.__v;
    // @ts-expect-error Property '__v' does not exist on type 'VNode<ClassAttributes<HTMLElement>>'.
    delete preactElement.__v;

    expect(parsedElement).toEqual(preactElement);
  });
});

describe('htmlparser2 option', () => {
  it('parses XHTML with xmlMode enabled', () => {
    // using self-closing syntax (`/>`) for non-void elements is invalid
    // which causes elements to nest instead of being rendered correctly
    // enabling htmlparser2 option xmlMode resolves this issue
    const options = { htmlparser2: { xmlMode: true } };
    expect(parse('<ul><li/><li/></ul>', options)).toMatchSnapshot();
  });
});

describe('styles', () => {
  it.each(['style', 'STYLE', 'StYlE'])(
    'renders element with attribute name: %s',
    (attributeName) => {
      const html = `<p ${attributeName}="color: red; font-size: 12px">Hello</p>`;
      expect(render(parse(html) as React.JSX.Element)).toBe(
        '<p style="color:red;font-size:12px">Hello</p>',
      );
    },
  );

  it('copes with invalid styles', () => {
    const html = '<p style="font - size: 1em">X</p>';
    const reactElement = parse(html) as React.JSX.Element;
    expect(render(reactElement)).toBe('<p>X</p>');
  });
});
