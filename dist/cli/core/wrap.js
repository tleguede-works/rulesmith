/** Word-wrap a paragraph to `width` columns, never splitting a word. */
export function wrap(text, width) {
    const out = [];
    for (const paragraph of text.split('\n')) {
        if (paragraph.trim() === '') {
            out.push('');
            continue;
        }
        let line = '';
        for (const word of paragraph.split(/\s+/)) {
            if (!line) {
                line = word;
                continue;
            }
            if (line.length + 1 + word.length <= width)
                line += ` ${word}`;
            else {
                out.push(line);
                line = word;
            }
        }
        if (line)
            out.push(line);
    }
    return out;
}
