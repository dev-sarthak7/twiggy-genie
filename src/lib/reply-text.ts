export type ReplyBlock = { kind: 'text'; text: string } | { kind: 'list'; items: string[] };

const LIST_ITEM = /^\s*(?:[-•*]|\d+\.)\s+(.+)$/;

/**
 * Splits a reply into paragraphs and lists. Genie is asked for plain text with simple dashes, so
 * this covers what it writes without a Markdown library. Stray bold markers are dropped.
 */
export function parseReply(reply: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  let startsNewBlock = true;
  for (const line of reply.replaceAll('**', '').split('\n')) {
    if (!line.trim()) {
      startsNewBlock = true;
      continue;
    }
    const item = line.match(LIST_ITEM)?.[1];
    const current = blocks.at(-1);
    // A blank line between two items does not split the list.
    if (item && current?.kind === 'list') current.items.push(item);
    else if (item) blocks.push({ kind: 'list', items: [item] });
    else if (current?.kind === 'text' && !startsNewBlock) current.text += `\n${line}`;
    else blocks.push({ kind: 'text', text: line });
    startsNewBlock = false;
  }
  return blocks;
}
