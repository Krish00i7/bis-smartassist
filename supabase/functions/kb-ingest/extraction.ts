// Lightweight HTML to title + cleaned text extraction.
// Removes boilerplate, scripts, styles, navigation, headers, and footers.
// Raw HTML is never stored.

export interface ExtractedDocument {
  title: string;
  text: string;
}

const MAX_CLEAN_TEXT_CHARS = 900000;
const MAX_TITLE_CHARS = 300;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  hellip: '\u2026',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  middot: '\u00b7',
  bull: '\u2022',
  deg: '\u00b0',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  sect: '\u00a7',
  para: '\u00b6',
  laquo: '\u00ab',
  raquo: '\u00bb',
  times: '\u00d7',
};

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+);/g, (match, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named !== undefined ? named : match;
  });
}

function cleanInlineText(value: string): string {
  return decodeHtmlEntities(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[\t\f\v\u00a0 ]+/g, ' ')
    .trim();
}

function extractTitle(source: string): string {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(source);
  if (titleMatch) {
    const title = cleanInlineText(titleMatch[1].replace(/<[^>]*>/g, ' '));
    if (title.length > 0) return title.slice(0, MAX_TITLE_CHARS);
  }
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(source);
  if (h1Match) {
    const heading = cleanInlineText(h1Match[1].replace(/<[^>]*>/g, ' '));
    if (heading.length > 0) return heading.slice(0, MAX_TITLE_CHARS);
  }
  return '';
}

// Many sites (including the BIS WordPress theme) put navigation, menus, sidebars,
// breadcrumbs, share bars, and footers in plain <div>/<ul> elements with descriptive
// class or id names instead of <nav>, <aside>, or <footer>. These keywords identify
// such page chrome so it is removed with its full nested content.
const CHROME_KEYWORDS = [
  'menu',
  'navbar',
  'navlist',
  'navigation',
  'topnav',
  'breadcrumb',
  'fbc',
  'sidebar',
  'footer',
  'header',
  'masthead',
  'sticky',
  'social',
  'share',
  'cookie',
  'consent',
  'quick_link',
  'modified-info',
  'pause-play',
  'what_we_area',
  'sidehover',
  'customer-logos',
  'widget',
  'toolbar',
  'pager',
  'pagination',
  'lang-switch',
  'language-switch',
  'dark-mode',
  'visually-hidden',
  'screen-reader',
  'sr-only',
  'covidlist',
] as const;

const CHROME_TAG_NAMES = 'div|section|aside|header|footer|nav|ul|ol|li|p|span|a|form|table';
const CHROME_OPEN_TAG = new RegExp(`<(${CHROME_TAG_NAMES})\\b([^>]*)>`, 'gi');

function attributesMarkChrome(attributeText: string): boolean {
  const classMatch = /\bclass\s*=\s*["']([^"']*)["']/i.exec(attributeText);
  const idMatch = /\bid\s*=\s*["']([^"']*)["']/i.exec(attributeText);
  const label = `${classMatch ? classMatch[1] : ''} ${idMatch ? idMatch[1] : ''}`.toLowerCase();
  if (label.trim().length > 0) {
    if (CHROME_KEYWORDS.some((keyword) => label.includes(keyword))) return true;
  }
  const styleMatch = /\bstyle\s*=\s*["']([^"']*)["']/i.exec(attributeText);
  if (styleMatch && /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(styleMatch[1])) {
    return true;
  }
  return false;
}

// Removes a chrome element from its opening tag to the matching closing tag,
// counting nested tags of the same name so inner content is not left behind.
function stripChromeElements(source: string): string {
  let result = source;
  let cursor = 0;
  for (let guard = 0; guard < 5000; guard += 1) {
    CHROME_OPEN_TAG.lastIndex = cursor;
    const match = CHROME_OPEN_TAG.exec(result);
    if (!match) break;
    const tagName = match[1].toLowerCase();
    const openEnd = match.index + match[0].length;
    if (!attributesMarkChrome(match[2] ?? '')) {
      cursor = openEnd;
      continue;
    }
    const anyTag = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
    anyTag.lastIndex = openEnd;
    let depth = 1;
    let removeEnd = -1;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = anyTag.exec(result))) {
      if (tagMatch[1]) {
        depth -= 1;
      } else if (!/\/\s*>$/.test(tagMatch[0])) {
        depth += 1;
      }
      if (depth === 0) {
        removeEnd = tagMatch.index + tagMatch[0].length;
        break;
      }
    }
    if (removeEnd === -1) {
      // Unbalanced chrome opening tag: drop only the tag and keep the text.
      result = result.slice(0, match.index) + ' ' + result.slice(openEnd);
      cursor = match.index;
    } else {
      result = result.slice(0, match.index) + ' ' + result.slice(removeEnd);
      cursor = match.index;
    }
  }
  return result;
}

export function extractHtml(html: string): ExtractedDocument {
  const title = extractTitle(html);
  let source = html.replace(/<!--[\s\S]*?-->/g, ' ');

  // Remove whole boilerplate or non-content elements with their content.
  const boilerplateTag = 'script|style|noscript|template|svg|canvas|iframe|object|embed|nav|header|footer|aside|form|button|select|textarea|dialog|menu';
  const fullElements = new RegExp(`<(${boilerplateTag})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
  source = source.replace(fullElements, ' ');
  // Remove any unmatched opening or closing boilerplate tags left behind.
  source = source.replace(new RegExp(`<\\/?(${boilerplateTag})\\b[^>]*>`, 'gi'), ' ');
  // Remove elements whose role marks page navigation or banners.
  source = source.replace(
    /<([a-z][a-z0-9]*)\b[^>]*\brole\s*=\s*["']?(navigation|banner|contentinfo|complementary|search|menu|menubar)["']?[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ' ',
  );
  // Document head metadata is not page text.
  source = source.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, ' ');
  // Remove class/id-marked navigation, menus, sidebars, breadcrumbs, share bars,
  // updated stamps, and other page chrome.
  source = stripChromeElements(source);

  // Preserve line breaks for common block elements.
  source = source
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n')
    .replace(
      /<\/(p|div|section|article|main|li|ul|ol|h[1-6]|tr|td|th|table|thead|tbody|blockquote|pre|dt|dd|figure|figcaption)\s*>/gi,
      '\n',
    )
    .replace(/<![^>]*>/g, ' ')
    .replace(/<\/?[A-Za-z][^>]*>/g, ' ');

  source = decodeHtmlEntities(source);
  source = source.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');

  const lines: string[] = [];
  for (const rawLine of source.split(/\r\n?|\n/)) {
    const line = rawLine.replace(/[\t\f\v\u00a0 ]+/g, ' ').trim();
    if (line.length > 0) lines.push(line);
  }

  let text = lines.join('\n').trim();
  if (text.length > MAX_CLEAN_TEXT_CHARS) {
    text = text.slice(0, MAX_CLEAN_TEXT_CHARS).trimEnd();
  }
  return { title, text };
}
