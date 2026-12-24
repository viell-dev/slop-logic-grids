//! Writes rules that fit together but make no sense, out of every piece there is.
use crate::chances::Chances;
use logic_grids_engine::rules::{Kind, Layer, Puzzle, Spot};
use serde_json::{Value, json};

/// What a name stands for: a kind of place, or something that has cells.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Of {
    Cell,
    Side,
    Corner,
    Direction,
    Line,
    /// An item of the set `group`.
    Group,
    /// One of the areas with this name.
    Area(&'static str),
}

impl Of {
    fn word(self) -> &'static str {
        self.spot().map_or("direction", Spot::word)
    }
    fn spot(self) -> Option<Spot> {
        match self {
            Self::Cell => Some(Spot::Cell),
            Self::Side => Some(Spot::Side),
            Self::Corner => Some(Spot::Corner),
            _ => None,
        }
    }
}
const SPOTS: [Of; 3] = [Of::Cell, Of::Side, Of::Corner];
/// Those that have cells.
const WIDE: [Of; 4] = [Of::Line, Of::Group, Of::Area("zone"), Of::Area("part")];

/// The names that a tree can use, with what they stand for.
#[derive(Clone, Default)]
pub struct Scope(Vec<(String, Of)>);

impl Scope {
    fn with(&self, name: &str, of: Of) -> Self {
        let mut names = self.0.clone();
        names.push((name.into(), of));
        Self(names)
    }
    fn names(&self, kinds: &[Of]) -> Vec<&str> {
        let own = self.0.iter().filter(|(_, of)| kinds.contains(of));
        own.map(|(name, _)| name.as_str()).collect()
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Want {
    Number,
    Truth,
}

/// Writes rules for a board. The board has the marks `dot`, `clue` and `tile`, the set `group` with a
/// `size`, and any layers. How deep a tree may still go is told by `deep`.
pub struct Writer<'a> {
    pub by: Chances,
    board: &'a Puzzle,
    /// The areas that a rule can ask for.
    areas: Vec<&'static str>,
    named: usize,
    /// Names of rules that others can ask about, with what they are said for.
    asked: Vec<(String, Option<Of>)>,
}

/// Puts something else where a tree speaks of `z`.
fn put(tree: &Value, other: &Value) -> Value {
    match tree {
        Value::Array(parts) => parts.iter().map(|part| put(part, other)).collect(),
        Value::String(name) if name == "z" => other.clone(),
        _ => tree.clone(),
    }
}
fn every(of: Of) -> Value {
    json!(["every", of.word()])
}

impl<'a> Writer<'a> {
    #[must_use]
    pub fn new(by: Chances, board: &'a Puzzle) -> Self {
        Self {
            by,
            board,
            areas: vec![],
            named: 0,
            asked: vec![],
        }
    }
    fn name(&mut self) -> String {
        self.named += 1;
        format!("n{}", self.named)
    }
    fn layer(&self, name: &str) -> Option<&'a Layer> {
        self.board.layers().iter().find(|layer| layer.name == name)
    }
    fn one_of(&mut self, words: &[&'static str]) -> &'static str {
        self.by.pick(words)
    }
    /// The first or the last cell, side or corner.
    fn end(&mut self, of: Of) -> Value {
        json!([self.one_of(&["first", "last"]), every(of)])
    }

    /// Some places, and what they are.
    fn places(&mut self, scope: &Scope, deep: usize) -> (Value, Of) {
        let (mut tree, of) = self.plain_places(scope, deep);
        if deep == 0 {
            return (tree, of);
        }
        if self.by.percent(30) {
            tree = self.only("where", &tree, of, scope, deep);
        }
        if !matches!(of, Of::Area(_)) && self.by.percent(10) {
            tree = self.only("while", &tree, of, scope, deep);
        }
        let own = scope.names(&[of]);
        if !own.is_empty() && self.by.percent(20) {
            let side = self.one_of(&["before", "after"]);
            tree = json!([side, self.by.pick(&own), tree]);
        }
        (tree, of)
    }
    fn plain_places(&mut self, scope: &Scope, deep: usize) -> (Value, Of) {
        let (near, wide) = (scope.names(&SPOTS), scope.names(&WIDE));
        let cells = scope.names(&[Of::Cell]);
        if !wide.is_empty() && self.by.percent(60) {
            return (json!(["at", self.by.pick(&wide), "cell"]), Of::Cell);
        }
        if !near.is_empty() && self.by.percent(60) {
            return self.at(scope, &near);
        }
        if !self.areas.is_empty() && self.by.percent(40) {
            let areas = *self.by.pick(&self.areas);
            return if !cells.is_empty() && self.by.percent(60) {
                (json!(["area", areas, self.by.pick(&cells)]), Of::Cell)
            } else {
                (json!(["areas", areas]), Of::Area(areas))
            };
        }
        if deep > 0 && self.by.percent(10) {
            return self.reach(scope, deep - 1);
        }
        if !cells.is_empty() && self.by.percent(15) {
            return self.ray(scope, &cells);
        }
        match self.by.below(8) {
            0 => {
                let families: Vec<_> = self.board.grid().families().chain(["any"]).collect();
                (json!(["lines", self.by.pick(&families)]), Of::Line)
            }
            1 => (json!(["given", "group"]), Of::Group),
            2 => (json!(["given", "dot"]), Of::Side),
            3 => {
                let side = self.one_of(&["side", "inner side"]);
                (json!(["every", side]), Of::Side)
            }
            4 => (every(Of::Direction), Of::Direction),
            5 => match self.about() {
                Some(places) => places,
                None => (every(Of::Cell), Of::Cell),
            },
            _ => (every(Of::Cell), Of::Cell),
        }
    }
    /// What lies at a place.
    fn at(&mut self, scope: &Scope, near: &[&str]) -> (Value, Of) {
        let from = *self.by.pick(near);
        let &(to, of) = self.by.pick(&[
            ("cell", Of::Cell),
            ("cell", Of::Cell),
            ("side", Of::Side),
            ("corner", Of::Corner),
            ("inner side", Of::Side),
            ("inner corner", Of::Corner),
        ]);
        let from_cell = scope.names(&[Of::Cell]).contains(&from);
        if from_cell && of == Of::Cell && self.by.percent(40) {
            let how = if self.board.grid().has_only_by_corner {
                self.one_of(&["by side or corner", "only by corner"])
            } else {
                "by side or corner"
            };
            return (json!(["at", from, to, how]), of);
        }
        (json!(["at", from, to]), of)
    }
    /// The places that another rule is said for.
    fn about(&mut self) -> Option<(Value, Of)> {
        let own = self.asked.iter();
        let own: Vec<_> = own
            .filter_map(|(rule, of)| Some((rule.clone(), (*of)?)))
            .collect();
        if own.is_empty() {
            return None;
        }
        let (rule, of) = self.by.pick(&own);
        Some((json!(["about", rule]), *of))
    }
    /// The places for which something holds.
    fn only(&mut self, piece: &str, tree: &Value, of: Of, scope: &Scope, deep: usize) -> Value {
        let name = self.name();
        let holds = self.truth(&scope.with(&name, of), deep - 1);
        json!([piece, name, tree, holds])
    }
    fn ray(&mut self, scope: &Scope, cells: &[&str]) -> (Value, Of) {
        let from = *self.by.pick(cells);
        let of = *self.by.pick(&[Of::Cell, Of::Cell, Of::Side]);
        let named = scope.names(&[Of::Direction]).into_iter().map(Value::from);
        let directions = self.board.grid().directions.iter();
        let directions = directions.map(|one| json!(["direction", one.name]));
        let ways: Vec<_> = named.chain(directions).collect();
        (json!(["ray", from, self.by.pick(&ways), of.word()]), of)
    }

    /// How two places next to each other compare, most often by what lies on both.
    fn step(&mut self, scope: &Scope, [a, b]: [&str; 2], of: Of, deep: usize) -> Value {
        let want = *self.by.pick(&[Want::Truth, Want::Number]);
        let read = self.read(&Scope::default().with(a, of), want);
        if read.is_empty() || self.by.percent(40) {
            return self.truth(&scope.with(a, of).with(b, of), deep);
        }
        let one = self.by.pick(&read).clone();
        let mut other = one.clone();
        // Some of what can be read doesn't depend on the place, and stays the same.
        if let Some(place) = other.get_mut(2) {
            *place = b.into();
        }
        if want == Want::Truth && self.by.percent(30) {
            return other;
        }
        json!([self.one_of(&["=", "!="]), one, other])
    }
    /// Where a way can begin, and what it leads over.
    fn start(&mut self, scope: &Scope) -> (Value, Of) {
        let clue = (json!(["given", "clue"]), Of::Cell);
        let mut starts = vec![
            (json!(["first", every(Of::Cell)]), Of::Cell),
            clue.clone(),
            clue,
            (json!(["given", "dot"]), Of::Side),
            (json!(["last", every(Of::Corner)]), Of::Corner),
        ];
        let own = scope.names(&[Of::Cell]).into_iter();
        starts.extend(own.map(|name| (name.into(), Of::Cell)));
        let (from, of) = self.by.pick(&starts).clone();
        if self.by.percent(30) {
            return (self.only("where", &every(of), of, scope, 1), of);
        }
        (from, of)
    }
    /// The way from place to place: two names, where it begins, and which steps it can take.
    fn way(&mut self, piece: &str, scope: &Scope, deep: usize) -> (Vec<Value>, Of) {
        let (start, of) = self.start(scope);
        let (a, b) = (self.name(), self.name());
        let step = self.step(scope, [&a, &b], of, deep);
        (vec![piece.into(), a.into(), b.into(), start, step], of)
    }
    fn reach(&mut self, scope: &Scope, deep: usize) -> (Value, Of) {
        let (mut tree, of) = self.way("reach", scope, deep);
        tree.extend(self.touch(of));
        (tree.into(), of)
    }
    fn steps(&mut self, scope: &Scope, deep: usize) -> Value {
        let (mut tree, of) = self.way("steps", scope, deep);
        let mut ends = vec![self.end(of)];
        ends.extend(scope.names(&[of]).into_iter().map(Value::from));
        tree.push(self.by.pick(&ends).clone());
        tree.extend(self.touch(of));
        tree.into()
    }
    /// In which way places touch. Sides have two ways, so it has to be said.
    fn touch(&mut self, of: Of) -> Option<Value> {
        match of {
            Of::Side => Some(self.one_of(&["at a cell", "at a corner"]).into()),
            Of::Cell => self.by.percent(30).then(|| "by side or corner".into()),
            _ => None,
        }
    }

    /// A piece that goes through places.
    fn over(
        &mut self,
        piece: &str,
        scope: &Scope,
        deep: usize,
        of: impl FnOnce(&mut Self, &Scope, usize) -> Option<Value>,
    ) -> Value {
        let (among, kind) = self.places(scope, deep);
        let name = self.name();
        let last = of(self, &scope.with(&name, kind), deep - 1);
        let tree = [piece.into(), name.into(), among].into_iter();
        tree.chain(last).collect()
    }
    fn over_numbers(&mut self, piece: &str, scope: &Scope, deep: usize) -> Value {
        self.over(piece, scope, deep, |own, inside, left| {
            Some(own.number(inside, left))
        })
    }

    /// One cell, and cells to look for it.
    fn member(&mut self, scope: &Scope) -> [Value; 2] {
        let printed = [every(Of::Cell), json!(["given", "clue"])];
        let shaded = self.layer("shade").is_some() && self.by.percent(50);
        let cells = if shaded {
            let name = self.name();
            json!(["where", name, every(Of::Cell), ["value", "shade", name]])
        } else {
            self.by.pick(&printed).clone()
        };
        match scope.names(&[Of::Cell]).last() {
            Some(&name) if self.by.percent(70) => [name.into(), cells],
            _ => {
                let end = self.one_of(&["first", "last"]);
                [json!([end, self.by.pick(&printed)]), cells]
            }
        }
    }

    /// What can be read on the places in scope.
    fn read(&mut self, scope: &Scope, want: Want) -> Vec<Value> {
        let mut places: Vec<(Value, Of)> = vec![];
        places.extend(scope.0.iter().map(|(name, of)| (name.as_str().into(), *of)));
        let spots = scope.0.iter().filter(|(_, of)| SPOTS.contains(of));
        let across = |of: Of| {
            of.spot()
                .is_some_and(|spot| self.board.grid().has_opposites(spot))
        };
        let around = spots.clone().rfind(|(_, of)| across(*of));
        if let (Some((one, of)), Some((middle, _))) = (spots.clone().next(), around)
            && spots.count() > 1
            && self.by.percent(30)
        {
            places.push((json!(["opposite", one, middle]), *of));
        }
        let mut found = vec![];
        for (place, of) in places {
            self.read_layers(&place, of, want, &mut found);
            let own = match (want, of) {
                (Want::Number, Of::Group) => vec![json!(["value", "size", place])],
                (Want::Number, Of::Cell) => vec![json!(["value", "clue", place])],
                (Want::Truth, Of::Side) => vec![json!(["has", "dot", place])],
                (Want::Truth, Of::Cell) => vec![json!(["has", "clue", place])],
                _ => vec![],
            };
            found.extend(own);
            if want == Want::Truth {
                let asked = self.asked.iter().filter(|(_, kind)| *kind == Some(of));
                found.extend(asked.map(|(rule, _)| json!(["holds", rule, place])));
            }
        }
        if want == Want::Truth {
            let asked = self.asked.iter().filter(|(_, kind)| kind.is_none());
            found.extend(asked.map(|(rule, _)| json!(["holds", rule])));
        }
        found
    }
    fn read_layers(&self, place: &Value, of: Of, want: Want, found: &mut Vec<Value>) {
        for layer in self.board.layers() {
            if of.spot().map(Kind::Spot) != Some(layer.on) {
                continue;
            }
            let has_numbers = layer.values.is_some();
            if has_numbers == (want == Want::Number) {
                found.push(json!(["value", layer.name, place]));
            }
            if want == Want::Truth && has_numbers && layer.empty {
                found.push(json!(["has", layer.name, place]));
            }
        }
    }

    pub fn number(&mut self, scope: &Scope, deep: usize) -> Value {
        let read = self.read(scope, Want::Number);
        if !read.is_empty() && self.by.percent(if deep > 0 { 45 } else { 85 }) {
            return self.by.pick(&read).clone();
        }
        if deep == 0 {
            return self.by.below(4).into();
        }
        let less = deep - 1;
        match self.by.below(18) {
            0 | 1 => self.over("count", scope, deep, |own, inside, left| {
                own.by.percent(80).then(|| own.truth(inside, left))
            }),
            2 | 3 => self.over("sum", scope, deep, |own, inside, left| {
                Some(if own.by.percent(20) {
                    own.truth(inside, left)
                } else {
                    own.number(inside, left)
                })
            }),
            4 | 5 => {
                let piece = self.one_of(&["least", "most"]);
                self.over_numbers(piece, scope, deep)
            }
            6 => self.over_numbers("product", scope, deep),
            7 => self.over_numbers("different", scope, deep),
            8 => self.over_numbers("digits", scope, 1),
            9 | 10 => {
                let piece = self.one_of(&["+", "-", "*", "apart"]);
                json!([piece, self.number(scope, less), self.number(scope, less)])
            }
            11 => {
                let piece = self.one_of(&["whole", "rest"]);
                json!([piece, self.number(scope, less), 1 + self.by.below(3)])
            }
            12 => {
                let when = self.truth(scope, less);
                json!([
                    "either",
                    when,
                    self.number(scope, less),
                    self.number(scope, less)
                ])
            }
            13 => {
                let [one, among] = self.member(scope);
                json!(["position", one, among])
            }
            14 => self.steps(scope, less),
            // A yes counts as 1.
            _ => json!(["+", self.truth(scope, less), self.by.below(3)]),
        }
    }

    pub fn truth(&mut self, scope: &Scope, deep: usize) -> Value {
        let read = self.read(scope, Want::Truth);
        if !read.is_empty() && self.by.percent(if deep > 0 { 25 } else { 80 }) {
            return self.by.pick(&read).clone();
        }
        if deep == 0 {
            let how = self.one_of(&["=", "!=", "<=", ">"]);
            return json!([how, self.number(scope, 0), self.number(scope, 0)]);
        }
        let less = deep - 1;
        match self.by.below(16) {
            0 => json!(["not", self.truth(scope, less)]),
            1 | 2 => {
                let piece = self.one_of(&["and", "or", "if"]);
                json!([piece, self.truth(scope, less), self.truth(scope, less)])
            }
            3 | 4 => {
                let piece = self.one_of(&["all", "some"]);
                self.over(piece, scope, deep, |own, inside, left| {
                    Some(own.truth(inside, left))
                })
            }
            5 => self.over_numbers("distinct", scope, deep),
            6 => {
                let how = self.one_of(&["=", "!="]);
                json!([how, self.truth(scope, less), self.truth(scope, less)])
            }
            7 => {
                let [one, among] = self.member(scope);
                json!(["in", one, among])
            }
            8 => self.connected(scope, less),
            9 if !self.areas.is_empty() => {
                let area = self.area(scope);
                json!(["in", self.some_cell(scope), area])
            }
            10 => {
                let how = self.one_of(&["moved", "turned", "turned or flipped"]);
                let group = self.group(scope, less);
                if self.by.percent(40) {
                    json!(["shape on", group, "tile", how])
                } else {
                    json!(["same shape", group, self.group(scope, less), how])
                }
            }
            _ => {
                let how = self.one_of(&["=", "=", "!=", "<", "<=", ">", ">="]);
                json!([how, self.number(scope, less), self.number(scope, less)])
            }
        }
    }
    fn connected(&mut self, scope: &Scope, deep: usize) -> Value {
        let mut among = vec![
            (every(Of::Cell), Of::Cell),
            (every(Of::Cell), Of::Cell),
            (every(Of::Corner), Of::Corner),
            (json!(["every", "inner side"]), Of::Side),
            (json!(["given", "clue"]), Of::Cell),
        ];
        if !self.areas.is_empty() {
            among.push((self.area(&Scope::default()), Of::Cell));
        }
        let (among, of) = self.by.pick(&among).clone();
        let name = self.name();
        let holds = if self.by.percent(90) {
            self.truth(&scope.with(&name, of), deep)
        } else {
            true.into()
        };
        let tree = [json!("connected"), name.into(), among, holds].into_iter();
        tree.chain(self.touch(of)).collect()
    }
    /// The area that some cell lies in.
    fn area(&mut self, scope: &Scope) -> Value {
        let areas = *self.by.pick(&self.areas);
        json!(["area", areas, self.some_cell(scope)])
    }
    fn some_cell(&mut self, scope: &Scope) -> Value {
        let cells = scope.names(&[Of::Cell]);
        if !cells.is_empty() && self.by.percent(60) {
            return (*self.by.pick(&cells)).into();
        }
        self.end(Of::Cell)
    }
    /// Some cells that have a shape.
    fn group(&mut self, scope: &Scope, deep: usize) -> Value {
        let wide = scope.names(&WIDE);
        if !wide.is_empty() && self.by.percent(60) {
            return json!(["at", self.by.pick(&wide), "cell"]);
        }
        if !self.areas.is_empty() && self.by.percent(60) {
            return self.area(scope);
        }
        self.only("where", &every(Of::Cell), Of::Cell, scope, deep + 1)
    }

    /// Areas called `zone`, and often some called `part` that each lie in one of them.
    pub fn areas(&mut self, walls: bool) -> Value {
        let zone = self.zone(walls);
        if self.by.percent(50) {
            self.areas = vec!["zone"];
            return json!({ "zone": zone });
        }
        let link = if zone["walls"].is_string() {
            json!(["not", ["value", "wall", "z"]])
        } else if let Some(same) = zone.get("same") {
            let of = |end: &str| put(&same[1], &json!([end, ["at", "z", "cell"]]));
            json!(["=", of("first"), of("last")])
        } else {
            zone.get("join").map_or(true.into(), |join| join[1].clone())
        };
        let more = self.truth(&Scope::default().with("z", Of::Side), 1);
        let mut part = json!({ "join": ["z", ["and", link, more]] });
        if let Some(of) = zone.get("of") {
            part["of"] = of.clone();
        }
        // Areas can't ask about other areas, so nobody knows of these before both are written.
        self.areas = vec!["zone", "part"];
        json!({ "zone": zone, "part": part })
    }
    /// What makes the areas called `zone`: walls, a value, a link between two cells, or only which
    /// cells they take. Rules can ask about them from now on. `walls` tells whether the layer
    /// `wall` can be drawn between them.
    fn zone(&mut self, walls: bool) -> Value {
        let cell = Scope::default().with("z", Of::Cell);
        let mut ways = vec![json!({}), {
            let link = self.truth(&Scope::default().with("z", Of::Side), 1);
            json!({ "join": ["z", link] })
        }];
        let mut same = self.read(&cell, Want::Number);
        same.extend(self.read(&cell, Want::Truth));
        let same = if self.by.percent(70) {
            self.by.pick(&same).clone()
        } else {
            self.number(&cell, 1)
        };
        ways.push(json!({ "same": ["z", same] }));
        if walls {
            ways.extend(std::iter::repeat_n(json!({ "walls": "wall" }), 3));
        }
        let mut zone = self.by.pick(&ways).clone();
        if zone == json!({}) || self.by.percent(30) {
            let of = self.truth(&Scope::default().with("y", Of::Cell), 1);
            zone["of"] = json!(["y", of]);
        }
        zone
    }

    /// A rule. Others can ask about it from then on, if it has a name.
    pub fn rule(&mut self, deep: usize, claim: bool) -> Value {
        if !claim && self.by.percent(15) {
            return json!({ "must": self.connected(&Scope::default(), 1) });
        }
        let mut rule = json!({});
        let mut scope = Scope::default();
        let mut about = None;
        if self.by.percent(65) {
            let deep = usize::from(self.by.percent(30));
            let (places, of) = self.places(&scope, deep);
            let name = self.name();
            scope = scope.with(&name, of);
            about = Some(of);
            rule["each"] = json!([name, places]);
        }
        rule["must"] = self.truth(&scope, deep);
        if claim {
            rule["claim"] = true.into();
        }
        if claim || self.by.percent(20) {
            let name = self.name();
            rule["name"] = name.as_str().into();
            self.asked.push((name, about));
        }
        rule
    }
    /// Takes the last rule back, so that no other one asks about it.
    pub fn forget(&mut self, rule: &Value) {
        self.asked.retain(|(name, _)| rule["name"] != name.as_str());
    }
}
