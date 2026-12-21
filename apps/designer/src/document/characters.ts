const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The characters of a text as a reader counts them. An accent or a skin tone stays with its letter. */
export const characters = (text: string): string[] => [...segmenter.segment(text)].map(({ segment }) => segment);

/** Fold full-width letters and digits only. Other compatibility forms may be different puzzle symbols. */
export function visibleCharacters(text: string): string {
  return text.replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .replace(/[０-９Ａ-Ｚａ-ｚ]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .normalize("NFC");
}
