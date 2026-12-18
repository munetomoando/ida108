import { useMemo } from 'react';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
const defaultLink = md.renderer.rules.link_open;
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = String(tokens[idx].attrGet('href') ?? '');
  if (/^https?:/.test(href)) {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener');
  }
  return defaultLink ? defaultLink(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
};

export default function Markdown({ source, inline = false }: { source: string; inline?: boolean }) {
  const html = useMemo(() => (inline ? md.renderInline(source) : md.render(source)), [source, inline]);
  if (inline) return <span dangerouslySetInnerHTML={{ __html: html }} />;
  return <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />;
}
