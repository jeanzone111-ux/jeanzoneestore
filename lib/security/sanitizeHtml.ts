/**
 * Shared HTML sanitizer for CMS / description HTML rendered via dangerouslySetInnerHTML.
 * Strips executable tags (<script>, <iframe>, <object>, <embed>, <svg>, <form>),
 * inline event handlers (on*), and javascript:/vbscript:/data:text/html URIs.
 */
export function sanitizeHtml(input: string | null | undefined): string {
  if (!input) return '';
  let html = String(input);

  // 1. Remove dangerous paired tags and their inner contents
  html = html.replace(
    /<\s*(script|iframe|object|embed|applet|svg|math|form|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // 2. Remove self-closing / unclosed dangerous tags
  html = html.replace(
    /<\s*\/?\s*(script|iframe|object|embed|applet|svg|math|form|meta|link|base|input|button)\b[^>]*>/gi,
    ''
  );
  // 3. Remove inline event handlers (onclick=, onerror=, onload=, etc.)
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // 4. Neutralize javascript:, vbscript:, and data:text/html URIs in href/src/action
  html = html.replace(
    /(href|src|action|xlink:href)\s*=\s*(['"])\s*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:[\s\S]*?\2/gi,
    '$1=$2#$2'
  );
  html = html.replace(
    /(href|src|action|xlink:href)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi,
    '$1="#"'
  );

  return html;
}
