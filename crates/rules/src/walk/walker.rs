use super::mode::{Comparison, Mode, Read, Result, Way};
use super::web::WebLink;
use crate::form::{Is, Kind, Links, Named, Node, Place, Puzzle, Rule, Sort, Takes};
use crate::grids::Spot;
use crate::pieces::Piece;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

/// A place with the truth that it is among those we speak of.
#[derive(Clone, Debug)]
pub struct Member<T> {
    pub place: Place,
    pub on: T,
}

#[derive(Clone, Debug)]
pub enum Value<T, N> {
    Truth(T),
    Number(N),
    /// One place, or nowhere, as the first of no places.
    Place(Option<Place>),
    Places(Rc<[Member<T>]>),
}
pub type ValueOf<M> = Value<<M as Mode>::Truth, <M as Mode>::Number>;

/// One place that a rule speaks about, and whether the rule holds there. There is no place if it
/// speaks about the whole puzzle.
#[derive(Clone, Debug)]
pub struct Case<T> {
    pub place: Option<Place>,
    /// Whether the rule speaks about it at all.
    pub on: T,
    pub holds: T,
}

/// Which cells lie in areas, and which of them hang together.
pub struct AreaWeb<M: Mode> {
    pub on: Vec<M::Truth>,
    pub web: M::Web,
}

/// A piece by its text, and the places that it speaks about.
type Key = (usize, Way, Vec<usize>);

/// Works out what the trees of a puzzle mean, in one mode. What it has worked out holds only while
/// the answer stays the same.
///
/// The names in use stand for places. `env` has them by number.
pub struct Walker<'a, M: Mode> {
    pub puzzle: &'a Puzzle,
    pub mode: &'a M,
    webs: RefCell<HashMap<usize, Rc<AreaWeb<M>>>>,
    values: RefCell<HashMap<Key, ValueOf<M>>>,
    distances: RefCell<HashMap<Key, Rc<[M::Number]>>>,
}

/// What a piece is asked for its meaning.
pub struct Ask<'a, M: Mode> {
    pub walker: &'a Walker<'a, M>,
    pub mode: &'a M,
    /// The piece with its parts.
    pub node: &'a Node,
    /// The places that the names in use stand for.
    pub env: &'a [Place],
    pub way: Way,
}

/// The parts of the piece by their position, as the walker works them out.
impl<M: Mode> Ask<'_, M> {
    pub fn truth(&self, k: usize, way: Way) -> Result<M::Truth> {
        self.walker.truth(self.node.tree(k), self.env, way)
    }
    pub fn number(&self, k: usize) -> Result<M::Number> {
        self.walker.number(self.node.tree(k), self.env)
    }
    pub fn place(&self, k: usize) -> Result<Place> {
        self.walker.place(self.node.tree(k), self.env)
    }
    pub fn places(&self, k: usize) -> Result<Vec<Member<M::Truth>>> {
        self.walker.places(self.node.tree(k), self.env)
    }
    /// Goes through the places at part 1 under the new name at part 0, as [`Walker::each`] does.
    pub fn each<R>(
        &self,
        asked: Option<&Node>,
        of: impl FnMut(&Member<M::Truth>, &[Place]) -> Result<R>,
    ) -> Result<Vec<R>> {
        let (name, places) = (self.node.new_name(0), self.node.tree(1));
        self.walker.each(places, name, self.env, asked, of)
    }
}

/// The names in use, and one more.
#[must_use]
pub fn bind(env: &[Place], name: usize, place: Place) -> Vec<Place> {
    let mut inside = env[..name].to_vec();
    inside.push(place);
    inside
}

impl<'a, M: Mode> Walker<'a, M> {
    #[must_use]
    pub fn new(puzzle: &'a Puzzle, mode: &'a M) -> Self {
        Self {
            puzzle,
            mode,
            webs: RefCell::default(),
            values: RefCell::default(),
            distances: RefCell::default(),
        }
    }

    pub fn value(&self, node: &Node, env: &[Place], way: Way) -> Result<ValueOf<M>> {
        let piece = match node.is {
            Is::Number(number) => return Ok(Value::Number(self.mode.number(Some(number)))),
            Is::Truth(truth) => return Ok(Value::Truth(self.mode.truth(truth))),
            Is::Name(name) => return Ok(Value::Place(Some(env[name]))),
            Is::Piece { piece, .. } => piece,
        };
        self.mode.step()?;
        let mean = || {
            if node.open
                && node.sort == Sort::Truth
                && let Some(short) = self.mode.short(node, env)?
            {
                return Ok(Value::Truth(short));
            }
            if self.is_nowhere(node, env)? {
                return Ok(self.nothing(node.sort));
            }
            piece.mean(&Ask {
                walker: self,
                mode: self.mode,
                node,
                env,
                way,
            })
        };
        // When it doesn't speak about all names in use, the same is asked again for every place
        // that the others stand for.
        let comes_again = env.is_empty() || node.about.len() < env.len();
        if comes_again && piece.leaves_out().is_none() {
            self.once(node, env, way, mean)
        } else {
            mean()
        }
    }

    /// Forgets everything but what hangs together.
    pub fn forget(&self) {
        self.values.borrow_mut().clear();
        self.distances.borrow_mut().clear();
    }

    fn key(node: &Node, env: &[Place], way: Way) -> Option<Key> {
        let Is::Piece {
            spelled: Some(spelled),
            ..
        } = &node.is
        else {
            return None;
        };
        let places = spelled.outside.iter().map(|&name| env[name].index);
        Some((spelled.text, way, places.collect()))
    }
    /// Works something out once for all pieces that read the same and speak about the same places.
    pub fn once(
        &self,
        node: &Node,
        env: &[Place],
        way: Way,
        make: impl FnOnce() -> Result<ValueOf<M>>,
    ) -> Result<ValueOf<M>> {
        let Some(key) = Self::key(node, env, way) else {
            return make();
        };
        if let Some(known) = self.values.borrow().get(&key) {
            return Ok(known.clone());
        }
        let value = make()?;
        self.values.borrow_mut().insert(key, value.clone());
        Ok(value)
    }
    /// The same for the number of steps to all places.
    pub fn distances_once(
        &self,
        node: &Node,
        env: &[Place],
        make: impl FnOnce() -> Result<Vec<M::Number>>,
    ) -> Result<Rc<[M::Number]>> {
        let Some(key) = Self::key(node, env, Way::Asked) else {
            return Ok(make()?.into());
        };
        if let Some(known) = self.distances.borrow().get(&key) {
            return Ok(known.clone());
        }
        let distances: Rc<[M::Number]> = make()?.into();
        self.distances.borrow_mut().insert(key, distances.clone());
        Ok(distances)
    }

    /// Whether a piece asks about one place, and that is nowhere.
    fn is_nowhere(&self, node: &Node, env: &[Place]) -> Result<bool> {
        let Is::Piece { piece, parts, .. } = &node.is else {
            return Ok(false);
        };
        for k in 0..parts.len().min(piece.takes().len()) {
            let Some(
                part @ Node {
                    is: Is::Piece { .. },
                    sort: Sort::Place(_),
                    ..
                },
            ) = node.maybe(k)
            else {
                continue;
            };
            if matches!(piece.takes()[k].is, Takes::Place)
                && matches!(self.value(part, env, Way::Asked)?, Value::Place(None))
            {
                return Ok(true);
            }
        }
        Ok(false)
    }
    /// Nowhere there is no number, nothing holds, and nothing lies beside it.
    fn nothing(&self, sort: Sort) -> ValueOf<M> {
        match sort {
            Sort::Truth => Value::Truth(self.mode.truth(false)),
            Sort::Number => Value::Number(self.mode.number(None)),
            Sort::Place(_) => Value::Place(None),
            Sort::Places(_) => Value::Places(Rc::new([])),
        }
    }

    pub fn truth(&self, node: &Node, env: &[Place], way: Way) -> Result<M::Truth> {
        match self.value(node, env, way)? {
            Value::Truth(truth) => Ok(truth),
            _ => unreachable!("the reader has made sure that this is a yes or no"),
        }
    }
    /// A yes counts as 1 and a no as 0.
    pub fn number(&self, node: &Node, env: &[Place]) -> Result<M::Number> {
        match self.value(node, env, Way::Asked)? {
            Value::Number(number) => Ok(number),
            Value::Truth(truth) => self.mode.as_number(truth),
            _ => unreachable!("the reader has made sure that this is a number"),
        }
    }
    /// The place that a part stands for. Nothing is asked about nowhere, so it is somewhere.
    pub fn place(&self, node: &Node, env: &[Place]) -> Result<Place> {
        match self.value(node, env, Way::Asked)? {
            Value::Place(Some(place)) => Ok(place),
            _ => unreachable!("the reader has made sure that this is a place"),
        }
    }
    /// Places that are certainly not meant are left out, so that nothing is asked about them.
    pub fn places(&self, node: &Node, env: &[Place]) -> Result<Vec<Member<M::Truth>>> {
        let on = self.mode.truth(true);
        match self.value(node, env, Way::Asked)? {
            Value::Place(place) => Ok(place
                .map(|place| Member { place, on })
                .into_iter()
                .collect()),
            Value::Places(places) => {
                let maybe = |member: &&Member<_>| self.mode.known(&member.on) != Some(false);
                Ok(places.iter().filter(maybe).cloned().collect())
            }
            _ => unreachable!("the reader has made sure that these are places"),
        }
    }

    /// Goes through places under a new name.
    ///
    /// `asked` is what is asked about each of them, if it makes no difference that a place comes
    /// several times. An area is then meant by each of its cells, and not only by the first, if only
    /// its cells are asked about. The solver takes that much easier.
    pub fn each<R>(
        &self,
        node: &Node,
        name: usize,
        env: &[Place],
        asked: Option<&Node>,
        mut of: impl FnMut(&Member<M::Truth>, &[Place]) -> Result<R>,
    ) -> Result<Vec<R>> {
        let mut members = None;
        if let (Is::Piece { piece, .. }, Some(asked)) = (&node.is, asked)
            && self.goes_by_cells(node, name, asked)
        {
            members = piece.loose(&Ask {
                walker: self,
                mode: self.mode,
                node,
                env,
                way: Way::Asked,
            })?;
        }
        let members = members.map_or_else(|| self.places(node, env), Ok)?;
        members
            .iter()
            .map(|member| of(member, &bind(env, name, member.place)))
            .collect()
    }

    /// Whether areas under a name are taken by their cells, and not only by the first ones.
    pub(super) fn goes_by_cells(&self, areas: &Node, name: usize, asked: &Node) -> bool {
        let Is::Piece { piece, .. } = &areas.is else {
            return false;
        };
        let all = match piece {
            Piece::AreasAll(_) => true,
            Piece::Where(_) => self.goes_by_cells(areas.tree(1), areas.new_name(0), areas.tree(2)),
            _ => false,
        };
        M::LOOSE && all && self.asks_only_for_cells(asked, name)
    }
    /// Whether a tree uses the area with this name only for the cells in it.
    fn asks_only_for_cells(&self, node: &Node, name: usize) -> bool {
        let is_name = |node: &Node| matches!(node.is, Is::Name(own) if own == name);
        let Is::Piece { piece, parts, .. } = &node.is else {
            return !is_name(node);
        };
        !node.about.contains(&name)
            || (0..parts.len()).all(|k| match (node.maybe(k), piece) {
                (None, _)
                | (
                    Some(Node {
                        is: Is::Name(_), ..
                    }),
                    Piece::At(_),
                ) => true,
                (Some(part), _) if !is_name(part) => self.asks_only_for_cells(part, name),
                (_, Piece::Holds(_)) => self.asks_only_for_cells(&self.rule(node, 0).must, 0),
                _ => false,
            })
    }

    /// The rule that a part names.
    pub fn rule(&self, node: &Node, k: usize) -> &'a Rule {
        match node.named(k) {
            Named::Rule(rule) => &self.puzzle.rules[*rule],
            _ => unreachable!("this part names a rule"),
        }
    }

    pub fn web(&self, areas: usize) -> Result<Rc<AreaWeb<M>>> {
        if let Some(known) = self.webs.borrow().get(&areas) {
            return Ok(known.clone());
        }
        let made = Rc::new(self.make_web(areas)?);
        self.webs.borrow_mut().insert(areas, made.clone());
        Ok(made)
    }
    fn make_web(&self, areas: usize) -> Result<AreaWeb<M>> {
        let (mode, puzzle) = (self.mode, self.puzzle);
        let areas = &puzzle.areas[areas];
        let cell = |index| {
            [Place {
                kind: Kind::CELL,
                index,
            }]
        };
        let cells = 0..puzzle.count(Kind::CELL);
        let on = cells.map(|index| match &areas.of {
            None => Ok(mode.truth(true)),
            Some(of) => self.truth(of, &cell(index), Way::Asked),
        });
        let on = on.collect::<Result<Vec<_>>>()?;
        let mut links = vec![];
        for side in puzzle.every(Kind::SIDE) {
            let beside = &puzzle.grid.at[Spot::Side][Spot::Cell][side.index];
            let &[a, b] = &beside[..] else { continue };
            if [a, b]
                .iter()
                .any(|&one| mode.known(&on[one]) == Some(false))
            {
                continue;
            }
            let joined = match &areas.links {
                Links::All => mode.truth(true),
                Links::Walls(walls) => match mode.value(&puzzle.layers[*walls], side.index)? {
                    Read::Truth(wall) => mode.not(wall),
                    Read::Number(_) => unreachable!("walls are a yes or no"),
                },
                Links::Join(join) => self.truth(join, &[side], Way::Asked)?,
                Links::Same(same) if same.sort == Sort::Truth => {
                    let first = self.truth(same, &cell(a), Way::Asked)?;
                    mode.same(first, self.truth(same, &cell(b), Way::Asked)?)?
                }
                Links::Same(same) => {
                    let first = self.number(same, &cell(a))?;
                    mode.compare(Comparison::Equal, &first, &self.number(same, &cell(b))?)?
                }
            };
            links.push(WebLink { a, b, joined });
        }
        // Lines can leave out a link inside of an area. Nothing else can.
        let exact = !matches!(areas.links, Links::Join(_));
        let web = mode.web(&on, links, exact)?;
        Ok(AreaWeb { on, web })
    }
    /// If a tree gives the cells in the area of one cell: the areas by their number, and that cell.
    pub fn area_meant(&self, node: &Node, env: &[Place]) -> Result<Option<(usize, usize)>> {
        let Is::Piece { piece, .. } = &node.is else {
            return Ok(None);
        };
        if self.is_nowhere(node, env)? {
            return Ok(None);
        }
        piece.area(&Ask {
            walker: self,
            mode: self.mode,
            node,
            env,
            way: Way::Asked,
        })
    }
    /// The cells in the area of a cell.
    pub fn area(&self, areas: usize, cell: usize) -> Result<ValueOf<M>> {
        let AreaWeb { web, .. } = &*self.web(areas)?;
        let member = |place: Place| {
            let on = self.mode.together(web, cell, place.index)?;
            Ok(Member { place, on })
        };
        let cells = self.puzzle.every(Kind::CELL).map(member);
        Ok(Value::Places(cells.collect::<Result<_>>()?))
    }

    /// The places that a rule speaks about, with what it says of each. `way` tells what is done
    /// with that.
    pub fn cases(&self, rule: &Rule, way: Way) -> Result<Vec<Case<M::Truth>>> {
        let Some(each) = &rule.each else {
            return Ok(vec![Case {
                place: None,
                on: self.mode.truth(true),
                holds: self.truth(&rule.must, &[], way)?,
            }]);
        };
        let asked = self.asked(&rule.must, (each, 0), &[], way, true)?;
        self.each(each, 0, &[], Some(&rule.must), |member, env| {
            Ok(Case {
                place: Some(member.place),
                on: member.on.clone(),
                holds: asked.truth(self, env)?,
            })
        })
    }
}
