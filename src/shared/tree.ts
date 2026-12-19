// The who's-who card: who married whom, the stepsons, the household and the village, laid out for 1920 by 1080.
// Pure data, so tests check the layout and the words without Phaser. Every text here is in case bible 10.3.
import type { PublicContent } from './content.ts';

export const TREE_BOX = { w: 420, h: 130 };

/** One person, centred on (x, y). `name` only for people who are not characters in content. */
export interface TreeBox { id: string; name?: string; role: string; x: number; y: number }

export const TREE = {
  title: "Who's who at Styles",
  boxes: [
    { id: 'cavendish', name: 'The late Mr Cavendish', role: 'Her first husband. Styles was his.', x: 250, y: 200 },
    { id: 'emily', role: 'Mistress of Styles. Rich in her own right.', x: 960, y: 200 },
    { id: 'alfred', role: 'Her second husband. Married this spring.', x: 1670, y: 200 },
    { id: 'lawrence', role: 'Her younger stepson. A poet.', x: 250, y: 430 },
    { id: 'john', role: 'Her elder stepson. Styles passes to him.', x: 730, y: 430 },
    { id: 'mary', role: "John's wife.", x: 1310, y: 430 },
    { id: 'cynthia', role: 'Her protégée, an orphan.', x: 250, y: 650 },
    { id: 'evie', role: 'Her companion. Left Styles after a row.', x: 730, y: 650 },
    { id: 'dorcas', role: 'Parlourmaid, ten years with her.', x: 1190, y: 650 },
    { id: 'cat', role: 'The house cat. That is me.', x: 1670, y: 650 },
    { id: 'poirot', role: 'Belgian refugee. Once a famous detective.', x: 730, y: 890 },
    { id: 'bauerstein', role: 'Poisons expert, staying in the village.', x: 1190, y: 890 },
  ] as TreeBox[],
  married: [['cavendish', 'emily'], ['emily', 'alfred'], ['john', 'mary']] as [string, string][],
  sons: { father: 'cavendish', sons: ['lawrence', 'john'], label: 'his sons' },
  headings: [{ text: 'The household', y: 545 }, { text: 'From the village', y: 785 }],
};

/**
 * One portrait in the Who's who window, with a role of one or two words. `name` as in TreeBox. Rows 0 and 1 are the
 * family tree on five columns; row 2 is the household (columns 0 to 3) and the village (4 and 5) on six.
 */
export interface SuspectBox { id: string; name?: string; short: string; row: 0 | 1 | 2; col: number }

/**
 * The Who's who window (spec: Who's who; board Suspects), an official record, so with full names (Gloria, 2026-12-17): Emily at the top between her two husbands, the Cavendish sons
 * under their father, Mary beside John, then Cynthia and Evie; below, the household and the village.
 */
export const SUSPECTS: SuspectBox[] = [
  { id: 'cavendish', name: 'The late Mr Cavendish', short: 'first husband', row: 0, col: 0.5 },
  { id: 'emily', name: 'Emily Inglethorp', short: 'mistress', row: 0, col: 2 },
  { id: 'alfred', name: 'Alfred Inglethorp', short: 'second husband', row: 0, col: 3.5 },
  { id: 'lawrence', name: 'Lawrence Cavendish', short: 'younger stepson', row: 1, col: 0 },
  { id: 'john', name: 'John Cavendish', short: 'elder stepson', row: 1, col: 1 },
  { id: 'mary', name: 'Mary Cavendish', short: "John's wife", row: 1, col: 2 },
  { id: 'cynthia', name: 'Cynthia Murdoch', short: 'protégée', row: 1, col: 3 },
  { id: 'evie', name: 'Evelyn (Evie) Howard', short: 'companion', row: 1, col: 4 },
  { id: 'dorcas', short: 'parlourmaid', row: 2, col: 0 },
  { id: 'cook', short: 'cook', row: 2, col: 1 },
  { id: 'manning', short: 'gardener', row: 2, col: 2 },
  { id: 'cat', short: 'house cat', row: 2, col: 3 },
  { id: 'poirot', short: 'detective', row: 2, col: 4 },
  { id: 'bauerstein', short: 'poisons expert', row: 2, col: 5 },
];
/** The bottom row's two groups: their headings and first columns. */
export const SUSPECT_GROUPS = [{ text: 'The household', col: 0 }, { text: 'From the village', col: 4 }];

type Box = { x: number; y: number; w: number; h: number };
/** Portrait sizes (width, height) of the tree's rows and of the bottom row, and the columns' centres, for a tree box. */
export interface WhoLayout { tree: Box; card: Box; rowY: [number, number, number]; big: [number, number]; small: [number, number]; colW: [number, number]; spot: (b: SuspectBox) => { x: number; y: number } }

/** One line of a label at text size `text`. */
export const labelLine = (text: number): number => Math.round(text * 1.3);

/**
 * Where everything goes in the Who's who window: its paper, the top of the content (below the title) and the screen's
 * text size `text` (19 on a desktop). A desktop shows the tree on the left and the detail card on the right (board
 * Suspects): each row has a heading, and a name and role of up to three lines under each portrait. A phone (`phone`) has
 * no room for both at its text size: the tree and the card each take the whole paper, one at a time; the tree is the
 * desktop's picture with portraits `face` px tall, and grows taller than the paper when it must (it scrolls).
 */
export function whoLayout(paper: Box, top: number, text: number, phone: boolean, face = 100): WhoLayout {
  const pad = Math.round(text * (phone ? 0.6 : 1.25)), h = paper.y + paper.h - pad - top;
  const inner = { x: paper.x + pad, w: paper.w - 2 * pad };
  const treeW = phone ? inner.w : Math.round((inner.w - pad) * 0.63);
  const line = labelLine(text);
  const big: [number, number] = phone ? [Math.round(face * 0.88), face] : [101, 115], small: [number, number] = phone ? big : [80, 96];
  const labels = 3 * line + 6; // a name of up to two lines and its role (stage 5c F10: the phone too)
  const head = Math.round(text * (phone ? 1.2 : 2.2)); // a heading row
  const y0 = top + head + big[1] / 2;
  const y1 = y0 + big[1] + labels + Math.round(text * (phone ? 0.2 : 1.6));
  const y2 = y1 + big[1] / 2 + labels + head + small[1] / 2 + (phone ? 0 : Math.round(text * 0.6));
  const tree = { x: inner.x, y: top, w: treeW, h: phone ? Math.max(h, y2 + small[1] / 2 + labels - line + pad - top) : h }; // the bottom row's names are one line
  const card = phone ? { x: inner.x, y: top, w: inner.w, h } : { x: inner.x + treeW + pad, y: top, w: inner.w - treeW - pad, h };
  const colW: [number, number] = [(tree.w - 2 * pad) / 5, (tree.w - 2 * pad) / 6];
  return {
    tree, card, rowY: [y0, y1, y2], big, small, colW,
    spot: (b) => ({ x: tree.x + pad + (b.col + 0.5) * colW[b.row === 2 ? 1 : 0], y: [y0, y1, y2][b.row] }),
  };
}

/** The name drawn in a box: its own, else the character's, else the cat's name. */
export const treeName = (pub: PublicContent, box: { id: string; name?: string }): string =>
  box.name ?? pub.characters.find((c) => c.id === box.id)?.name ?? (box.id === 'cat' ? pub.intro.catName : box.id);

/** A profile's fact fields, in the order the detail card shows them. */
export const PROFILE_FIELDS = ['where', 'gain', 'known'] as const;

/**
 * What a person's profile shows for this notebook: each field's facts whose source (and every `also`) is found or is 'intro', and each open
 * question once something raised it, marked answered once its `answeredBy` is found. Undefined for a person without a profile.
 */
export function profileView(pub: PublicContent, notebook: string[], id: string) {
  const p = pub.characters.find((c) => c.id === id)?.profile;
  if (!p) return undefined;
  const found = (src?: string) => src === 'intro' || (src !== undefined && notebook.includes(src)); // 'intro': told in the opening (R8)
  return {
    relation: p.relation,
    fields: PROFILE_FIELDS.filter((k) => p[k]?.length).map((k) => // a field with no facts at all is left out, not shown as "Nothing yet."
      ({ key: k, facts: (p[k] ?? []).filter((f) => found(f.source) && (f.also ?? []).every(found)).map((f) => f.text) })),
    questions: (p.questions ?? []).filter((q) => !q.raisedBy || q.raisedBy.some(found)).map((q) => ({ text: q.text, answered: found(q.answeredBy) })),
  };
}
