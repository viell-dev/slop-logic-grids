use super::*;

const NOTCHED: [Stretch; 5] = [[0, 0, 2], [1, 0, 5], [2, 1, 4], [3, 3, 6], [4, 3, 3]];

fn grid(pattern: &'static dyn Pattern, stretches: &[Stretch]) -> Grid {
    piled(1, pattern, stretches)
}
fn piled(levels: i32, pattern: &'static dyn Pattern, stretches: &[Stretch]) -> Grid {
    let pile = Pile { pattern, levels };
    Grid::new(pile, pile.cells(stretches).collect())
}
/// A board and one with notches, of every pattern, on one level and on three.
fn grids() -> Vec<Grid> {
    let all = |&pattern: &&'static dyn Pattern| {
        [
            grid(pattern, &pattern.board(4, 3)),
            grid(pattern, &NOTCHED),
            piled(3, pattern, &pattern.board(2, 2)),
        ]
    };
    PATTERNS.iter().flat_map(all).collect()
}
fn sorted<T: Ord>(list: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut list: Vec<_> = list.into_iter().collect();
    list.sort();
    list
}
fn names<'a>(grid: &'a Grid, spot: Spot, list: &[usize]) -> Vec<&'a str> {
    sorted(list.iter().map(|&one| &grid.names[spot][one][..]))
}
/// The corners of a cell.
fn corners(grid: &Grid) -> usize {
    grid.at[Spot::Cell][Spot::Corner][0].len()
}
fn is(grid: &Grid, kind: &str) -> bool {
    grid.pattern.name() == kind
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

/// A flower: one cell in the middle, and the six around it.
#[test]
fn hexagons_have_names_for_all_that_is_at_them() {
    let pattern = &hexagon::Hexagon;
    let grid = grid(pattern, &pattern.board(3, 3));
    assert_eq!(grid.names[Spot::Cell].len(), 7);
    assert_eq!(grid.names[Spot::Side].len(), 30);
    assert_eq!(grid.names[Spot::Corner].len(), 24);
    let middle = grid.find(Spot::Cell, "f:1,1").unwrap();
    let at = |to: Spot| -> Vec<_> {
        let all = grid.at[Spot::Cell][to][middle].iter();
        all.map(|&one| &grid.names[to][one][..]).collect()
    };
    // Clockwise, from the top.
    assert_eq!(
        at(Spot::Corner),
        [
            "v:1,1,N", "v:2,0,S", "v:1,2,N", "v:1,1,S", "v:0,2,N", "v:1,0,S"
        ]
    );
    assert_eq!(
        at(Spot::Side),
        [
            "e:1,1,NE", "e:2,1,W", "e:1,2,NW", "e:0,2,NE", "e:1,1,W", "e:1,1,NW"
        ]
    );
    // They touch six others, and none of them only by a corner.
    assert_eq!(grid.at[Spot::Cell][Spot::Cell][middle].len(), 6);
    for (near, beside) in grid.near.iter().zip(&grid.at[Spot::Cell][Spot::Cell]) {
        assert_eq!(sorted(near.iter().copied()), sorted(beside.iter().copied()));
    }
    let beside = |side: &str| {
        let side = grid.find(Spot::Side, side).unwrap();
        names(&grid, Spot::Cell, &grid.at[Spot::Side][Spot::Cell][side])
    };
    assert_eq!(beside("e:1,1,NE"), ["f:1,1", "f:2,0"]);
    assert_eq!(beside("e:1,1,W"), ["f:0,1", "f:1,1"]);
    assert_eq!(beside("e:1,1,NW"), ["f:1,0", "f:1,1"]);
    let around = |corner: &str| {
        let corner = grid.find(Spot::Corner, corner).unwrap();
        names(
            &grid,
            Spot::Cell,
            &grid.at[Spot::Corner][Spot::Cell][corner],
        )
    };
    assert_eq!(around("v:1,1,N"), ["f:1,0", "f:1,1", "f:2,0"]);
    assert_eq!(around("v:1,1,S"), ["f:0,2", "f:1,1", "f:1,2"]);
}
#[test]
fn only_hexagons_never_touch_by_a_corner_alone() {
    for grid in grids() {
        assert_eq!(grid.has_only_by_corner, !is(&grid, "hexagon"));
        let pairs = grid.near.iter().zip(&grid.at[Spot::Cell][Spot::Cell]);
        let found = pairs
            .into_iter()
            .any(|(near, beside)| near.len() > beside.len());
        assert_eq!(found, grid.has_only_by_corner);
    }
}
#[test]
fn a_place_on_a_level_has_the_level_in_its_name() {
    let grid = piled(3, &square::Square, &[[0, 0, 1]]);
    let at = |from, to: Spot, name: &str| {
        let one = grid.find(from, name).unwrap();
        names(&grid, to, &grid.at[from][to][one])
    };
    let middle = "f:0,0/1";
    assert_eq!(
        at(Spot::Cell, Spot::Cell, middle),
        ["f:0,0/0", "f:0,0/2", "f:1,0/1"]
    );
    assert_eq!(
        at(Spot::Cell, Spot::Corner, middle),
        ["v:0,0/1", "v:0,1/1", "v:1,0/1", "v:1,1/1"]
    );
    assert_eq!(
        at(Spot::Cell, Spot::Side, middle),
        [
            "e:0,0,N/1",
            "e:0,0,U/1",
            "e:0,0,U/2",
            "e:0,0,W/1",
            "e:0,1,N/1",
            "e:1,0,W/1"
        ]
    );
    assert_eq!(
        at(Spot::Side, Spot::Cell, "e:0,0,U/2"),
        ["f:0,0/1", "f:0,0/2"]
    );
    assert_eq!(at(Spot::Side, Spot::Corner, "e:0,0,U/2"), [""; 0]);
    // The board ends above its first level and below its last one.
    assert_eq!(grid.find(Spot::Side, "e:0,0,U/0"), None);
    assert_eq!(grid.find(Spot::Side, "e:0,0,U/3"), None);
    // Cells that only touch by a corner lie on one level.
    let middle = grid.find(Spot::Cell, middle).unwrap();
    assert_eq!(sorted(grid.near[middle].iter().copied()).len(), 3);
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
        let sides = corners(&grid);
        let way_up = |cell: usize| {
            let name = grid.names[Spot::Cell][cell].split('/').next().unwrap();
            is(&grid, "triangle").then(|| name.chars().last())
        };
        let cells = 0..grid.names[Spot::Cell].len();
        for (from, to) in cells
            .clone()
            .flat_map(|from| cells.clone().map(move |to| (from, to)))
        {
            let ways = |how| unique(grid.moves(how, from, to)).len();
            let same_way_up = way_up(from) == way_up(to);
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
            // Three cells meet at a corner of hexagons, and three sides around a triangle.
            let odd = match around {
                Spot::Cell => "triangle",
                Spot::Side => "",
                Spot::Corner => "hexagon",
            };
            assert_eq!(grid.has_opposites(around), !is(&grid, odd));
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
                    !grid.inner[Spot::Corner][corner]
                        || !grid.has_opposites(Spot::Corner)
                        || on.is_some_and(|on| sides.contains(&on))
                );
            }
        }
    }
}
#[test]
fn something_lies_across_a_square_but_not_across_a_triangle() {
    for grid in grids() {
        for (cell, sides) in grid.at[Spot::Cell][Spot::Side].iter().enumerate() {
            // As many sides lie between them on the one way around the cell as on the other.
            let count = corners(&grid);
            for (k, &side) in sides[..count].iter().enumerate() {
                let on = grid.opposite(Spot::Side, side, Spot::Cell, cell);
                let across = count
                    .is_multiple_of(2)
                    .then(|| sides[(k + count / 2) % count]);
                assert_eq!(on, across);
                assert_eq!(on.is_some(), !is(&grid, "triangle"));
            }
        }
    }
}

#[test]
fn a_direction_leads_straight_across_a_side() {
    for grid in grids() {
        for (side, cells) in grid.at[Spot::Side][Spot::Cell].iter().enumerate() {
            let &[first, second] = &cells[..] else {
                continue;
            };
            let across = |cell| grid.opposite(Spot::Cell, cell, Spot::Side, side);
            assert_eq!([first, second].map(across), [Some(second), Some(first)]);
            let leads = |one: &&Direction| one.next[first] == Some(second);
            // Two neighbours in a strip of triangles are neighbours in another strip as well.
            let ways = if is(&grid, "triangle") && !grid.names[Spot::Side][side].contains('U') {
                2
            } else {
                1
            };
            assert_eq!(grid.directions.iter().filter(leads).count(), ways);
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
/// Two cells on top, three in the middle, and two at the bottom.
#[test]
fn a_board_of_hexagons_has_three_kinds_of_lines() {
    let pattern = &hexagon::Hexagon;
    let grid = grid(pattern, &pattern.board(3, 3));
    let family = |name: &str| {
        let lines = grid.lines.iter().filter(|line| line.family == name);
        let cells = |line: &Line| -> Vec<_> {
            let cells = line.cells.iter();
            cells
                .map(|&cell| grid.names[Spot::Cell][cell].clone())
                .collect()
        };
        lines.map(cells).collect::<Vec<_>>()
    };
    assert_eq!(
        family("row"),
        [
            vec!["f:1,0", "f:2,0"],
            vec!["f:0,1", "f:1,1", "f:2,1"],
            vec!["f:0,2", "f:1,2"]
        ]
    );
    assert_eq!(
        family("falling strip"),
        [
            vec!["f:0,1", "f:0,2"],
            vec!["f:1,0", "f:1,1", "f:1,2"],
            vec!["f:2,0", "f:2,1"]
        ]
    );
    assert_eq!(
        family("rising strip"),
        [
            vec!["f:0,1", "f:1,0"],
            vec!["f:0,2", "f:1,1", "f:2,0"],
            vec!["f:1,2", "f:2,1"]
        ]
    );
    let ahead = |name: &str| {
        let direction = grid.directions.iter().find(|one| one.name == name).unwrap();
        let next = direction.next[grid.find(Spot::Cell, "f:1,1").unwrap()].unwrap();
        grid.names[Spot::Cell][next].clone()
    };
    assert_eq!(["right", "left"].map(ahead), ["f:2,1", "f:0,1"]);
    assert_eq!(["down right", "up left"].map(ahead), ["f:1,2", "f:1,0"]);
    assert_eq!(["up right", "down left"].map(ahead), ["f:2,0", "f:0,2"]);
}
#[test]
fn levels_have_lines_of_their_own_and_pillars_between_them() {
    let grid = piled(2, &square::Square, &[[0, 0, 1], [1, 0, 0]]);
    let line = |line: &Line| {
        let cells = names(&grid, Spot::Cell, &line.cells).join(" ");
        format!("{}: {cells}", line.name)
    };
    let lines: Vec<_> = grid.lines.iter().map(line).collect();
    assert_eq!(
        lines,
        [
            "row 1 on level 0: f:0,0/0 f:1,0/0",
            "row 2 on level 0: f:0,1/0",
            "row 1 on level 1: f:0,0/1 f:1,0/1",
            "row 2 on level 1: f:0,1/1",
            "column 1 on level 0: f:0,0/0 f:0,1/0",
            "column 2 on level 0: f:1,0/0",
            "column 1 on level 1: f:0,0/1 f:0,1/1",
            "column 2 on level 1: f:1,0/1",
            "pillar 1: f:0,0/0 f:0,0/1",
            "pillar 2: f:1,0/0 f:1,0/1",
            "pillar 3: f:0,1/0 f:0,1/1",
        ]
    );
    let families: Vec<_> = grid.families().collect();
    assert_eq!(families, ["row", "column", "pillar"]);
    let names: Vec<_> = grid.directions.iter().map(|one| one.name).collect();
    assert_eq!(names, ["right", "left", "down", "up", "below", "above"]);
}
#[test]
fn sides_and_corners_go_around_a_cell() {
    for grid in grids() {
        for cell in 0..grid.names[Spot::Cell].len() {
            let corners = &grid.at[Spot::Cell][Spot::Corner][cell];
            // Those between two levels come after the others.
            let (sides, above) = grid.at[Spot::Cell][Spot::Side][cell].split_at(corners.len());
            for &side in above {
                assert_eq!(grid.at[Spot::Side][Spot::Corner][side].len(), 0);
            }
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
fn a_board_of_hexagons_gets_narrower_away_from_its_middle() {
    let rows = |wide, high| -> Vec<_> {
        let rows = hexagon::Hexagon.board(wide, high).into_iter();
        rows.map(|[_, first, last]| last - first + 1).collect()
    };
    assert_eq!(rows(5, 5), [3, 4, 5, 4, 3]);
    assert_eq!(rows(4, 2), [4, 3]);
    assert_eq!(rows(2, 9), [1, 2, 1]);
    assert_eq!(rows(1, 1), [1]);
}
#[test]
fn a_line_goes_on_behind_a_hole_but_a_direction_does_not() {
    let grid = grid(&square::Square, &[[0, 0, 0], [0, 2, 2]]);
    assert_eq!(grid.lines[0].cells, [0, 1]);
    assert_eq!(grid.directions[0].next, [None, None]);
}
