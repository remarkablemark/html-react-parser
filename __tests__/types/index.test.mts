import parse from '../../esm/index.mjs';

// $ExpectType string | Element | Element[]
parse('<p>text</p>');

// $ExpectType string | Element | Element[]
parse('<p>text</p>', { trim: true });
