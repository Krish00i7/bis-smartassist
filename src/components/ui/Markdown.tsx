import { Fragment, useMemo, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface MarkdownProps {
  content: string;
  className?: string;
  onCitationClick?: (index: number) => void;
}

const MARKER_RE = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g;
const CODE_SPLIT_RE = /(```[\s\S]*?```|`[^`\n]*`)/g;
const INLINE_RE =
  /`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|(?<![A-Za-z0-9])_[^_\n]+_(?![A-Za-z0-9])|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\[\d{1,2}(?:\s*,\s*\d{1,2})*\]/g;
const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const HEADING_CLASSES = [
  'mt-5 mb-2 font-display text-xl font-bold tracking-tight text-slate-900 first:mt-0 dark:text-slate-100',
  'mt-5 mb-2 font-display text-lg font-bold tracking-tight text-slate-900 first:mt-0 dark:text-slate-100',
  'mt-4 mb-1.5 font-display text-base font-bold text-slate-900 first:mt-0 dark:text-slate-100',
  'mt-3 mb-1.5 text-[15px] font-bold text-slate-900 first:mt-0 dark:text-slate-100',
];

/** Removes duplicate citation numbers and merges multi-citation markers. */
function dedupeCitationMarkers(content: string): string {
  const seen = new Set<number>();
  const parts = content.split(CODE_SPLIT_RE);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part
        .replace(MARKER_RE, (_full, body: string) => {
          const nums = body
            .split(',')
            .map((value) => Number(value.trim()))
            .filter((value) => Number.isInteger(value) && value >= 1);
          const unique = Array.from(new Set(nums));
          if (unique.length === 0) return '';
          const fresh = unique.filter((value) => !seen.has(value));
          for (const value of unique) seen.add(value);
          if (fresh.length === 0) return '';
          return `[${fresh.join(', ')}]`;
        })
        .replace(/[ \t]+([.,;:!?।])/g, '$1');
    })
    .join('')
    .trim();
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function renderInline(
  text: string,
  keyPrefix: string,
  onCitationClick?: (index: number) => void,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = new RegExp(INLINE_RE.source, INLINE_RE.flags);
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIndex = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${tokenIndex++}`;

    if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[0.86em] text-slate-800 dark:bg-slate-800 dark:text-slate-100"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') || token.startsWith('__')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
          {renderInline(inner, key, onCitationClick)}
        </strong>,
      );
    } else if (token.startsWith('~~')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <del key={key} className="text-slate-500">
          {renderInline(inner, key, onCitationClick)}
        </del>,
      );
    } else if (token.startsWith('*') || token.startsWith('_')) {
      const inner = token.slice(1, -1);
      nodes.push(<em key={key}>{renderInline(inner, key, onCitationClick)}</em>);
    } else if (token.includes('](')) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-words font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 transition hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200"
          >
            {renderInline(linkMatch[1], key, onCitationClick)}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      const body = token.slice(1, -1);
      const nums = body
        .split(',')
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isInteger(value) && value >= 1);
      nodes.push(
        <sup key={key} className="mx-0.5 inline-flex translate-y-[-0.12em] items-center gap-0.5 text-[0.68em] font-bold leading-none">
          {nums.map((num, index) => (
            <Fragment key={index}>
              {index > 0 ? <span className="text-slate-400">,</span> : null}
              {onCitationClick ? (
                <button
                  type="button"
                  onClick={() => onCitationClick(num)}
                  aria-label={`View source ${num}`}
                  className="rounded-md bg-brand-50 px-1 py-0.5 text-brand-700 transition hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:bg-brand-500/15 dark:text-brand-300 dark:hover:bg-brand-500/25"
                >
                  {num}
                </button>
              ) : (
                <span className="rounded-md bg-brand-50 px-1 py-0.5 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                  {num}
                </span>
              )}
            </Fragment>
          ))}
        </sup>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isBlockStart(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed.length === 0 ||
    /^#{1,6}\s+/.test(trimmed) ||
    /^```/.test(trimmed) ||
    /^>\s?/.test(trimmed) ||
    /^(?:---|\*\*\*|___)$/.test(trimmed) ||
    LIST_RE.test(line)
  );
}

function renderMarkdown(content: string, onCitationClick?: (index: number) => void): ReactNode[] {
  const normalized = dedupeCitationMarkers(content);
  const lines = normalized.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const key = `block-${blockKey++}`;

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    const fence = /^```([\w-]*)\s*$/.exec(trimmed);
    if (fence) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '```') {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={key}
          className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-[13px] leading-relaxed text-slate-100 dark:bg-slate-900/90"
        >
          <code className="font-mono">{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = Math.min(heading[1].length, 4);
      const headingClass = HEADING_CLASSES[level - 1];
      const contentNodes = renderInline(heading[2], key, onCitationClick);
      if (level === 1) blocks.push(<h1 key={key} className={headingClass}>{contentNodes}</h1>);
      else if (level === 2) blocks.push(<h2 key={key} className={headingClass}>{contentNodes}</h2>);
      else if (level === 3) blocks.push(<h3 key={key} className={headingClass}>{contentNodes}</h3>);
      else blocks.push(<h4 key={key} className={headingClass}>{contentNodes}</h4>);
      i += 1;
      continue;
    }

    if (/^(?:---|\*\*\*|___)$/.test(trimmed)) {
      blocks.push(<hr key={key} className="my-5 border-slate-200 dark:border-slate-700" />);
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headerCells = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().length > 0 && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={key}
          className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                {headerCells.map((cell, cellIndex) => (
                  <th
                    key={cellIndex}
                    scope="col"
                    className="border-b border-slate-200 px-3 py-2.5 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100"
                  >
                    {renderInline(cell, `${key}-h-${cellIndex}`, onCitationClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                >
                  {headerCells.map((_, cellIndex) => (
                    <td
                      key={cellIndex}
                      className="align-top px-3 py-2.5 text-slate-700 dark:text-slate-200"
                    >
                      {renderInline(row[cellIndex] ?? '', `${key}-r-${rowIndex}-${cellIndex}`, onCitationClick)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={key}
          className="my-3 border-l-2 border-brand-300 pl-4 text-slate-600 italic dark:border-brand-500/60 dark:text-slate-300"
        >
          {quoteLines.map((quoteLine, quoteIndex) => (
            <p key={quoteIndex}>
              {renderInline(quoteLine, `${key}-q-${quoteIndex}`, onCitationClick)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    const listMatch = LIST_RE.exec(line);
    if (listMatch) {
      const items: Array<{ ordered: boolean; indent: number; text: string }> = [];
      while (i < lines.length) {
        const match = LIST_RE.exec(lines[i]);
        if (match) {
          items.push({
            indent: match[1].length,
            ordered: /\d/.test(match[2]),
            text: match[3],
          });
          i += 1;
          continue;
        }
        const nextLine = lines[i];
        if (
          nextLine.trim().length > 0 &&
          /^\s+/.test(nextLine) &&
          items.length > 0 &&
          !isBlockStart(nextLine.trim())
        ) {
          items[items.length - 1].text += `\n${nextLine.trim()}`;
          i += 1;
          continue;
        }
        break;
      }

      const groups: Array<{ ordered: boolean; items: typeof items }> = [];
      for (const item of items) {
        const lastGroup = groups[groups.length - 1];
        if (lastGroup && lastGroup.ordered === item.ordered) lastGroup.items.push(item);
        else groups.push({ ordered: item.ordered, items: [item] });
      }

      blocks.push(
        <div key={key} className="my-3 space-y-1">
          {groups.map((group, groupIndex) => {
            const listClass = cn(
              'space-y-1.5 pl-5 marker:text-slate-400 dark:marker:text-slate-500',
              group.ordered ? 'list-decimal' : 'list-disc',
            );
            return group.ordered ? (
              <ol key={groupIndex} className={listClass}>
                {group.items.map((item, itemIndex) => (
                  <li
                    key={itemIndex}
                    style={item.indent > 0 ? { marginLeft: `${Math.min(item.indent, 8) * 0.35}rem` } : undefined}
                  >
                    {item.text.split('\n').map((part, partIndex) => (
                      <Fragment key={partIndex}>
                        {partIndex > 0 ? <br /> : null}
                        {renderInline(part, `${key}-g${groupIndex}-i${itemIndex}-p${partIndex}`, onCitationClick)}
                      </Fragment>
                    ))}
                  </li>
                ))}
              </ol>
            ) : (
              <ul key={groupIndex} className={listClass}>
                {group.items.map((item, itemIndex) => (
                  <li
                    key={itemIndex}
                    style={item.indent > 0 ? { marginLeft: `${Math.min(item.indent, 8) * 0.35}rem` } : undefined}
                  >
                    {item.text.split('\n').map((part, partIndex) => (
                      <Fragment key={partIndex}>
                        {partIndex > 0 ? <br /> : null}
                        {renderInline(part, `${key}-g${groupIndex}-i${itemIndex}-p${partIndex}`, onCitationClick)}
                      </Fragment>
                    ))}
                  </li>
                ))}
              </ul>
            );
          })}
        </div>,
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length && lines[i].trim().length > 0 && !isBlockStart(lines[i])) {
      if (lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break;
      paragraphLines.push(lines[i]);
      i += 1;
    }
    if (paragraphLines.length === 0) {
      i += 1;
      continue;
    }
    blocks.push(
      <p key={key} className="my-3 first:mt-0 last:mb-0">
        {paragraphLines.map((paragraphLine, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 ? <br /> : null}
            {renderInline(paragraphLine, `${key}-l${lineIndex}`, onCitationClick)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return blocks;
}

/** Safe Markdown renderer. Raw HTML is shown as text, never executed. */
export function Markdown({ content, className, onCitationClick }: MarkdownProps) {
  const nodes = useMemo(() => renderMarkdown(content, onCitationClick), [content, onCitationClick]);
  return (
    <div
      className={cn(
        'min-w-0 break-words text-[15px] leading-7 text-slate-700 sm:text-base dark:text-slate-200',
        className,
      )}
    >
      {nodes}
    </div>
  );
}
