/** What a call has to say. The engine makes these as JSON. */

/** What stands on places, by the names of the layer and of the place, as `known` in a file. */
export type Answer = Record<string, Record<string, boolean | number>>;
/** An answer that can be unfinished. Where nothing is known yet, there is `null`. */
export type Draft = Record<string, Record<string, boolean | number | null>>;

/** The way from a rule to one of its parts: `["must", 2, 1]`. */
export type Path = (string | number)[];

/** Something in the file of a puzzle, or in an answer, that doesn't fit. */
export type Problem = {
  /** Whole sentences for the author. */
  text: string;
  /** The position in the list of rules, if it is about a rule. */
  rule?: number;
  /** The name of the areas, if it is about those. */
  areas?: string;
  /** The way from there to the piece: `["must", 2, 1]`. */
  path?: Path;
  /** Nothing is wrong, but something has not been filled in yet. */
  gap?: true;
};
export type Problems = { problems: Problem[] };
/** Something that could be a slip, though nothing is wrong. */
export type Note = {
  /** Whole sentences for the author. */
  text: string;
  /** The position of a rule that leaves out some places as they lack a number, or of a claim that changes nothing. */
  rule?: number;
  places?: string[];
  /** The name of what no rule speaks about. */
  about?: string;
  /** Only this number on it is never read. That of a mark has the same name as the mark. */
  number?: string;
};
/** There are only notes when there are no problems. */
export type Notes = Problems & { notes?: Note[] };

/** One sentence for every rule, and one or two for all areas of a name. Whatever is missing is `___`. */
export type Sentences = {
  areas: Record<string, string>;
  rules: string[];
  /** The sentence of every rule again, piece by piece. */
  parts: Phrased[][];
};
/** A text, or what stands in a blank of a ready-made rule. */
export type Phrased = string | {
  /** The name of the blank. */
  blank: string;
  text: string;
  /** Everything that can go in there, if there are only some choices. */
  choices?: string[];
  /** Any number can go in there. */
  number?: true;
};

/** A part of a rule: a number, yes or no, a name, or a list that begins with the name of a piece. */
export type Tree = number | boolean | string | null | Tree[];
/** What the rules should be about. */
export type About = {
  /** The name of a mark, a set or areas. Without one, it is what the player enters. */
  about?: string;
  /** Whether the order of the cells in an item means something, as on a line. */
  ordered?: boolean;
  /** Puts those first that it seems to mean, and tells which numbers go into them. */
  answer?: Draft;
};
/**
 * A ready-made rule as a file uses it, and its sentence. Blanks that nothing is usual for are left out. `fit` is there
 * when an answer was given and the time was enough.
 */
export type Offer = { use: string; with: Record<string, Tree>; parts: Phrased[]; fit?: Fit };
/** How a rule goes with an answer, counted in the places that it is about. The whole puzzle counts as one. */
export type Fit = {
  obeyed: number;
  broken: number;
  /** Where the answer doesn't tell yet. */
  open: number;
  /** Everywhere that it is broken, which can be more than what is counted. The whole puzzle has no name. */
  places: string[];
  /** How it would go with the same marks in other places. It is missing when that can't be. */
  elsewhere?: { obeyed: number; broken: number };
};
export type Offers = { offers: Offer[] };

/** A rule in its own words: for which places it is said, and what has to hold. */
export type OwnRule = { name?: string; text?: string; claim?: boolean; each?: Tree; must: Tree };
/** A rule, and what stands on its block. */
export type Built = { rule: OwnRule; blocks: Bit[] };
/** Words, the name that a place gets here, a word that can be exchanged, or another block. */
export type Bit = string | { name: string } | Choice | Block;
/** One of some words. `gap` tells what kind of word is missing. */
export type Choice = { path: Path; choices: Chosen[] } & ({ text: string } | { gap: string });
/** What a file has at that path, and the word for it. */
export type Chosen = { with: Tree; text: string };
/** A part of a rule: a piece with parts of its own, a number, a word, or a gap. */
export type Block = {
  path: Path;
  /** What it stands for. A `value` can be a number or a yes or no. */
  is: "number" | "truth" | "place" | "places" | "value";
  /** The piece around it has more parts than it needs, so this one can be taken out. */
  extra?: true;
} & (
  /** `help` tells what the piece is for. */
  | { parts: Bit[]; help?: string }
  | { number: number }
  /** The name of a place, or something with a few choices. */
  | { text: string; choices?: Chosen[] }
  /** What can go in there. An `optional` gap can stay empty. */
  | { gap: string; optional?: true }
);

/** What fits somewhere in a rule, the likeliest first, and whether any number does. */
export type Fits = { fits: Fitting[]; number: boolean };
export type Fitting = {
  with: Tree;
  /** What it says. `…` stands for what is there already and stays a part of it. */
  text: string;
  /**
   * The name of a place, a part of what is there already, something about a thing in the puzzle, any other piece, or a
   * yes or no that would count as 1 or 0.
   */
  of: "name" | "part" | "thing" | "piece" | "counted";
  /** What it is for, in one sentence. */
  help?: string;
  /** The same with another word on its block. None of them is among the others that fit. */
  alike?: { with: Tree; text: string }[];
};

/** Nobody can tell. That is never a verdict. */
export type Unknown =
  | { verdict: "stopped"; why: "time" | "memory" }
  /** A rule needs something that the engine can't work out. */
  | { verdict: "cannot say"; text: string; rule?: number };

/** How many answers a puzzle has, with up to two of them. */
export type Proof = ({ verdict: "none" | "one" | "more" } | Unknown) & { answers: Answer[] };

/**
 * What stands on every place that the player fills, in some answer. It is `known` when every place is finished. Those that
 * are missing after it was stopped are places that nothing is known about.
 */
export type Possible = ({ verdict: "known" } | Unknown) & { layers: Record<string, Record<string, Options>> };
/** `null` stands for an empty place. Without any answer, every place ends with nothing. */
export type Options = {
  /** What it holds in some answer. Two of these at different places needn't go together. */
  can: Entry[];
  /** What nobody knows yet. It is missing when the place is finished. */
  open?: Entry[];
};
export type Entry = boolean | number | null;

/** What is wrong at one place, in words. `places` are where it shows, such as the two cells with the same number. */
export type Reason = { text: string; places: string[] };

/**
 * What a wrong answer breaks, and where. A rule about the whole puzzle names no places. `why` goes with the first few
 * places, in the same order, or has one reason if there are none. It is `null` where the places say it all.
 */
export type Broken = ({ rule: number } | { layer: string } | { areas: string }) & {
  places: string[];
  why?: (Reason | null)[];
};

/**
 * Whether some rules can't all hold together. `least` tells that all of them are needed for that, with every place that
 * is named. Otherwise there was no time to leave out more. If there are no rules, what is printed already can't be.
 */
export type Clash =
  | { verdict: "some" }
  | { verdict: "none"; rules: { rule: number; places: string[] }[]; least: boolean }
  | Unknown;

/** Rules by their position in the file. */
export type Question = {
  one: number[];
  other: number[];
  /** Rules that hold in any case. All that are not named are left out. */
  granted?: number[];
};
/**
 * Whether two rules mean the same. `one` is an answer that obeys only the first of them, and `null` when it is proven
 * that there is none. It is missing when nobody could tell. `other` is the same for the second one.
 */
export type Comparison = ({ verdict: "same" | "different" } | Unknown) & { one?: Answer | null; other?: Answer | null };

/**
 * Whether a rule of the author means the same as a ready-made one in this puzzle. It is `different` from all of them
 * also when every answer obeys it, or none does.
 */
export type Recognised = { verdict: "same"; offer: Offer } | { verdict: "different" } | Unknown;

export type Check =
  | { verdict: "right" }
  /**
   * When there are hidden choices, nobody can say what is broken. Of an unfinished answer, `open` holds the positions of
   * the rules that nobody can tell yet.
   */
  | { verdict: "wrong"; broken?: Broken[]; open?: number[] }
  /** Nothing is wrong so far. */
  | { verdict: "open"; open: number[] }
  | Unknown;
