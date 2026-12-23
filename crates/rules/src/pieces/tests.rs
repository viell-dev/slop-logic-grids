use super::*;

/// Whoever reads a rule has to see all of its parts.
#[test]
fn the_words_of_a_piece_name_all_its_parts() {
    for piece in Piece::ALL {
        let words = piece.say();
        for (k, slot) in piece.takes().iter().enumerate() {
            let bare = words.contains(&format!("{{{k}}}"));
            let with_words = words.contains(&format!("{{{k}:"));
            assert!(bare || with_words, "{words} leaves out {k}");
            // Words before a part that isn't there would hang in the air.
            assert_eq!(with_words, slot.optional, "{words}");
        }
        assert!(
            !words.contains(&format!("{{{}", piece.takes().len())),
            "{words}"
        );
    }
}
