// Gloria, 2026-12-17: speech names everyone by first name or job ("Alfred", "the cook"), except Dr Bauerstein and
// Mr Cavendish; records and documents keep full names (15:58). The story documents (docs/story/) predate the first rule,
// so tests that compare speech with them map their names first.

const RULES: [RegExp, string][] = [
  [/Mrs Emily Inglethorp/g, 'Emily'], [/Mr Alfred Inglethorp/g, 'Alfred'], [/Mr John Cavendish/g, 'John'],
  [/Emily Agnes Inglethorp, wife of Alfred Inglethorp/g, 'Emily Agnes, wife of Alfred'],
  [/Emily Inglethorp/g, 'Emily'], [/Alfred Inglethorp/g, 'Alfred'], [/Evelyn Howard/g, 'Evie'], [/Cynthia Murdoch/g, 'Cynthia'],
  [/(John|Mary|Lawrence) Cavendish/g, '$1'],
  [/(?:Mrs|Madame) Inglethorp/g, 'Emily'], [/(?:Mr|Monsieur) Inglethorp/g, 'Alfred'], [/\bInglethorp\b/g, 'Alfred'],
  [/(?:Mrs|Madame) Cavendish/g, 'Mary'], [/Mr L\. Cavendish/g, 'Lawrence'],
  [/Miss Howard/g, 'Evie'], [/My dear Evelyn/g, 'My dear Evie'], [/Dearest Evelyn/g, 'Dearest Evie'],
  [/(?:Miss|Mademoiselle) Cynthia/g, 'Cynthia'], [/C\. Murdoch/g, 'Cynthia'],
  [/(?:Mr|Monsieur) John/g, 'John'], [/(?:Mr|Monsieur) Lawrence/g, 'Lawrence'],
  [/Do Evie and Alfred get on\?/g, 'Does Evie get on with Alfred?'], // the plain swap would print a spoiler phrase
];

/** A story document's text with the people named as the game names them. */
export const firstNames = (text: string): string => RULES.reduce((s, [re, to]) => s.replace(re, to), text);

/**
 * Surnames and titles the game no longer uses for its people, in English, Dutch and Chinese. The two exceptions,
 * "Dr Bauerstein" and "Mr Cavendish" (John, or the late father), do not match.
 */
const CAST = '(?:Emily|Alfred|Evie|John|Mary|Lawrence|Cynthia|L\\. Cavendish)';
export const BANNED = new RegExp([
  'Inglethorp', 'Howard', 'Murdoch', 'Evelyn', '\\b(?:John|Mary|Lawrence) Cavendish', '\\b(?:Mrs|Madame|[Mm]evrouw) Cavendish', 'Cavendish ?(?:夫人|太太)',
  `\\b(?:Mrs|Miss|Mr|Madame|Mademoiselle|Monsieur|[Mm]evrouw|[Mm]eneer|[Jj]uffrouw)\\.? ${CAST}`, `${CAST} ?(?:夫人|先生|小姐|太太)`,
  '\\b(?:Mrs|Mr|Monsieur)\\.? I\\b',
].join('|'));

/**
 * `text` without its quotations ('…', ‘…’, “…”, „…”, 「…」, 『…』): what an evidence text says in the cat's own words. An
 * apostrophe inside a word (Emily's) or Dutch 's (tegen zessen 's avonds) does not end a quotation.
 */
export const unquoted = (text: string): string =>
  text.replace(/(?<!\p{L})'(?:[^']|(?<=\p{L})'(?=\p{L})|(?<=\s)'(?=s\s))*'(?!\p{L})/gu, '')
    .replace(/[‘“„「『][^’”」』]*[’”」』]/gu, '');
