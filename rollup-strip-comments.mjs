import { parse } from 'acorn';

// Comments that stay in the bundles: license notices and build tools' directives
const KEEP = /@license|@preserve|copyright|licen[sc]e|[@#]__PURE__|webpackIgnore|@vite-ignore/i;

// Rollup plugin that removes comments from a bundle and leaves the code as it
// is, so that the code in a stack trace can be found in the source files.
export default function stripCommentsPlugin() {
  return {
    name: 'stripcomments',
    renderChunk(code) {
      return {code: stripComments(code), map: null};
    }
  };
}

export function stripComments(code) {
  const comments = [];
  let out = '';
  let pos = 0;
  parse(code, {ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, onComment: comments});
  groupComments(comments, code).forEach(group => {
    if (group.some(o => o.type == 'Line' && code.startsWith('#!', o.start) || KEEP.test(o.value))) return;
    group.forEach(o => {
      let {start, end} = o;
      let replacement = '';
      while (start > pos && /[ \t]/.test(code[start - 1])) start--;
      const startsLine = start === 0 || code[start - 1] == '\n';
      if (startsLine && code[end] == '\n') {
        end++; // remove the entire line
      } else if (startsLine) {
        start = o.start; // keep the indentation of the code after a comment
      } else if (o.type == 'Block') {
        // code on either side stays separate; a line break can end a statement
        replacement = o.value.includes('\n') ? '\n' : ' ';
      }
      out += code.slice(pos, start) + replacement;
      pos = end;
    });
  });
  return out + code.slice(pos);
}

// Consecutive line comments are kept or removed together, because a license
// notice can have several lines.
function groupComments(comments, code) {
  const groups = [];
  comments.forEach(o => {
    const group = groups[groups.length - 1];
    const prev = group && group[group.length - 1];
    if (prev && prev.type == 'Line' && o.type == 'Line' && !code.slice(prev.end, o.start).trim()) {
      group.push(o);
    } else {
      groups.push([o]);
    }
  });
  return groups;
}
