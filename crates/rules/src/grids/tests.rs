use super::*;

const NOTCHED: [Stretch; 5] = [[0, 0, 2], [1, 0, 5], [2, 1, 4], [3, 3, 6], [4, 3, 3]];

fn grid(pattern: &'static dyn Pattern, stretches: &[Stretch]) -> Grid {
    let cells = stretches
        .iter()
        .flat_map(|&[line, first, last]| (first..=last).map(move |at| pattern.cell(line, at)));
    Grid::new(pattern, cells.collect())
}
/// A board and one with notches, of every pattern.
fn grids() -> Vec<Grid> {
    let both = |&pattern| [grid(pattern, &pattern.board(4, 3)), grid(pattern, &NOTCHED)];
    PATTERNS.iter().flat_map(both).collect()
}
fn sorted<T: Ord>(list: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut list: Vec<_> = list.into_iter().collect();
    list.sort();
    list
}
fn names<'a>(grid: &'a Grid, spot: Spot, list: &[usize]) -> Vec<&'a str> {
    sorted(list.iter().map(|&one| &grid.names[spot][one][..]))
}
fn is_square(grid: &Grid) -> bool {
    grid.pattern.name() == "square"
}

#[test]
fn squares_have_the_names_of_the_designer() {
    let grid = grid(&square::Square, &[[0, 0, 1], [1, 0, 1]]);
    let at = |from, to: Spot, one: usize| names(&grid, to, &grid.at[from][to][one]);
    let cell = grid.find(Spot::Cell, "f:1,0").unwrap();
    assert_eq!(at(Spot::Cell, Spot::Cell, cell), ["f:0,0", "f:1,1"]);
    assert_eq!(
        at(Spot::Cell, Spot::Side, cell),
        ["e:1,0,N", "e:1,0,W", "e:1,1,N", "e:2,0,W"]
    );
    assert_eq!(
        at(Spot::Cell, Spot::Corner, cell),
        ["v:1,0", "v:1,1", "v:2,0", "v:2,1"]
    );
    assert_eq!(
        names(&grid, Spot::Cell, &grid.near[cell]),
        ["f:0,0", "f:0,1", "f:1,1"]
    );
    let side = grid.find(Spot::Side, "e:1,0,W").unwrap();
    assert_eq!(at(Spot::Side, Spot::Cell, side), ["f:0,0", "f:1,0"]);
    assert_eq!(at(Spot::Side, Spot::Corner, side), ["v:1,0", "v:1,1"]);
    assert_eq!(grid.find(Spot::Side, "f:1,0"), None);
}
#[test]
fn triangles_have_the_names_of_the_designer() {
    // The first triangle, the one that points the other way below it, and its two neighbours.
    let grid = grid(&triangle::Triangle, &triangle::Triangle.board(2, 2));
    let at = |from, to: Spot, one: usize| names(&grid, to, &grid.at[from][to][one]);
    let cells = |name: &str| at(Spot::Cell, Spot::Cell, grid.find(Spot::Cell, name).unwrap());
    let all: Vec<_> = (0..4).collect();
    let all = names(&grid, Spot::Cell, &all);
    let middle: Vec<_> = all.iter().filter(|cell| cells(cell).len() == 3).collect();
    assert_eq!((middle.len(), all.len()), (1, 4));
    for cell in &all {
        let one = grid.find(Spot::Cell, cell).unwrap();
        assert_eq!(at(Spot::Cell, Spot::Side, one).len(), 3);
        assert_eq!(at(Spot::Cell, Spot::Corner, one).len(), 3);
        assert_eq!(grid.near[one].len(), 3);
    }
}

#[test]
fn a_direction_leads_to_a_neighbour_and_back() {
    for grid in grids() {
        for pair in grid.directions.chunks(2) {
            for (from, to) in pair[0].next.iter().enumerate() {
                let Some(to) = *to else { continue };
                assert_eq!(pair[1].next[to], Some(from));
                assert!(grid.at[Spot::Cell][Spot::Cell][from].contains(&to));
            }
        }
    }
}

#[test]
fn a_move_keeps_every_shape() {
    for grid in grids() {
        let cells = 0..grid.names[Spot::Cell].len();
        for (from, to) in cells
            .clone()
            .flat_map(|from| cells.clone().map(move |to| (from, to)))
        {
            for one in grid.moves(How::TurnedOrFlipped, from, to) {
                assert_eq!(grid.land(one, from), Some(to));
                for cell in cells.clone() {
                    let Some(landed) = grid.land(one, cell) else {
                        continue;
                    };
                    // What touches a cell still touches it, in the same way.
                    for beside in [&grid.at[Spot::Cell][Spot::Cell], &grid.near] {
                        let moved = beside[cell]
                            .iter()
                            .filter_map(|&other| grid.land(one, other));
                        let moved: Vec<_> = moved.collect();
                        assert!(moved.iter().all(|other| beside[landed].contains(other)));
                        assert_eq!(unique(moved.iter().copied()).len(), moved.len());
                    }
                }
            }
        }
    }
}
#[test]
fn every_way_to_put_one_cell_onto_another_is_known() {
    for grid in grids() {
        let sides = grid.at[Spot::Cell][Spot::Side][0].len();
        let way_up = |cell: usize| grid.names[Spot::Cell][cell].chars().last();
        let cells = 0..grid.names[Spot::Cell].len();
        for (from, to) in cells
            .clone()
            .flat_map(|from| cells.clone().map(move |to| (from, to)))
        {
            let ways = |how| unique(grid.moves(how, from, to)).len();
            let same_way_up = is_square(&grid) || way_up(from) == way_up(to);
            assert_eq!(ways(How::Moved), usize::from(same_way_up));
            assert_eq!(ways(How::Turned), sides);
            assert_eq!(ways(How::TurnedOrFlipped), 2 * sides);
        }
    }
}

#[test]
fn what_lies_opposite_comes_back() {
    for grid in grids() {
        for around in Spot::ALL {
            assert_eq!(
                grid.has_opposites(around),
                around != Spot::Cell || is_square(&grid)
            );
            for spot in Spot::ALL {
                for middle in 0..grid.names[around].len() {
                    for one in 0..grid.names[spot].len() {
                        let other = grid.opposite(spot, one, around, middle);
                        if let Some(other) = other {
                            assert_eq!(grid.opposite(spot, other, around, middle), Some(one));
                        }
                        if spot == around && one == middle {
                            assert_eq!(other, grid.has_opposites(around).then_some(one));
                        }
                    }
                }
            }
        }
    }
}
#[test]
fn a_line_goes_straight_on_at_a_corner() {
    for grid in grids() {
        let cells = &grid.at[Spot::Side][Spot::Cell];
        for (corner, sides) in grid.at[Spot::Corner][Spot::Side].iter().enumerate() {
            for &side in sides {
                // It leaves by a side that has no cell in common with the one it came by.
                let on = grid.opposite(Spot::Side, side, Spot::Corner, corner);
                assert!(
                    on.is_none_or(|on| cells[on].iter().all(|cell| !cells[side].contains(cell)))
                );
                assert!(
                    !grid.inner[Spot::Corner][corner] || on.is_some_and(|on| sides.contains(&on))
                );
            }
        }
    }
}
#[test]
fn something_lies_across_a_square_but_not_across_a_triangle() {
    for grid in grids() {
        let touch = &grid.at[Spot::Side][Spot::Side];
        for (cell, sides) in grid.at[Spot::Cell][Spot::Side].iter().enumerate() {
            for &side in sides {
                let on = grid.opposite(Spot::Side, side, Spot::Cell, cell);
                let across = |&&one: &&usize| one != side && !touch[side].contains(&one);
                let across = sides.iter().find(across).copied();
                assert_eq!(on, across);
                assert_eq!(on.is_some(), is_square(&grid));
            }
        }
    }
}

#[test]
fn a_board_of_squares_has_rows_and_columns() {
    let pattern = &square::Square;
    let grid = grid(pattern, &pattern.board(3, 2));
    let line = |line: &Line| {
        format!(
            "{}: {}",
            line.name,
            names(&grid, Spot::Cell, &line.cells).join(" ")
        )
    };
    let lines: Vec<_> = grid.lines.iter().map(line).collect();
    assert_eq!(
        lines,
        [
            "row 1: f:0,0 f:1,0 f:2,0",
            "row 2: f:0,1 f:1,1 f:2,1",
            "column 1: f:0,0 f:0,1",
            "column 2: f:1,0 f:1,1",
            "column 3: f:2,0 f:2,1",
        ]
    );
}
/// Drawn from the picture of the smallest large triangle: one on top, and three below it.
#[test]
fn a_board_of_triangles_has_three_kinds_of_lines() {
    let pattern = &triangle::Triangle;
    let grid = grid(pattern, &pattern.board(2, 2));
    let [top, left, middle, right] = ["f:1,0,R", "f:0,1,R", "f:1,1,L", "f:1,1,R"];
    let cells = |line: &Line| {
        let cells = line
            .cells
            .iter()
            .map(|&cell| grid.names[Spot::Cell][cell].clone());
        cells.collect::<Vec<_>>()
    };
    let family = |name: &str| {
        let lines = grid.lines.iter().filter(|line| line.family == name);
        lines.map(cells).collect::<Vec<_>>()
    };
    assert_eq!(family("row"), [vec![top], vec![left, middle, right]]);
    assert_eq!(
        family("falling strip"),
        [vec![left], vec![top, middle, right]]
    );
    assert_eq!(
        family("rising strip"),
        [vec![left, middle, top], vec![right]]
    );
    let ahead = |name: &str| {
        let direction = grid.directions.iter().find(|one| one.name == name).unwrap();
        let next = direction.next[grid.find(Spot::Cell, middle).unwrap()].unwrap();
        grid.names[Spot::Cell][next].clone()
    };
    assert_eq!(["right", "left"].map(ahead), [right, left]);
    assert_eq!(["down right", "up left"].map(ahead), [right, top]);
    assert_eq!(["up right", "down left"].map(ahead), [top, left]);
}
#[test]
fn sides_and_corners_go_around_a_cell() {
    for grid in grids() {
        for cell in 0..grid.names[Spot::Cell].len() {
            let sides = &grid.at[Spot::Cell][Spot::Side][cell];
            let corners = &grid.at[Spot::Cell][Spot::Corner][cell];
            assert_eq!(sides.len(), corners.len());
            for (k, &side) in sides.iter().enumerate() {
                let ends = [corners[k], corners[(k + 1) % corners.len()]];
                let joined = grid.at[Spot::Side][Spot::Corner][side].iter().copied();
                assert_eq!(sorted(joined), sorted(ends));
                assert!(grid.at[Spot::Side][Spot::Cell][side].contains(&cell));
            }
        }
    }
}
#[test]
fn a_board_of_triangles_is_a_large_one_or_its_lowest_rows() {
    let pattern = &triangle::Triangle;
    let cells =
        [3, 2, 1].map(|high| grid(pattern, &pattern.board(3, high)).names[Spot::Cell].len());
    assert_eq!(cells, [9, 8, 5]);
}
#[test]
fn a_line_goes_on_behind_a_hole_but_a_direction_does_not() {
    let grid = grid(&square::Square, &[[0, 0, 0], [0, 2, 2]]);
    assert_eq!(grid.lines[0].cells, [0, 1]);
    assert_eq!(grid.directions[0].next, [None, None]);
}
