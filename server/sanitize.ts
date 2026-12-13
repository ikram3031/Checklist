import sanitizeHtml from 'sanitize-html';

export function sanitizeRichHtml(dirtyHtml: string | undefined | null): string {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') {
    return '';
  }

  return sanitizeHtml(dirtyHtml, {
    allowedTags: [
      'p',
      'br',
      'b',
      'strong',
      'i',
      'em',
      'u',
      'ul',
      'ol',
      'li',
      'code',
      'pre',
      'a',
      'div',
      'span',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attribs): sanitizeHtml.Tag => {
        const href = attribs.href || '';
        const isSafe =
          href.startsWith('http://') ||
          href.startsWith('https://') ||
          href.startsWith('mailto:');
        if (!isSafe) {
          return { tagName: 'span', attribs: {} as sanitizeHtml.Attributes };
        }
        return {
          tagName: 'a',
          attribs: {
            href,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        };
      },
    },
  });
}
