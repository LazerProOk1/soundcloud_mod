//! Picks the words of a song that are heard best, to look the song up by them when its name leads to
//! another one.

use std::collections::HashSet;

use super::align::likeliest;
use super::helper::{Heard, LETTERS, ROW_SECS, SIGNS};

/// Fewer words are in many songs, more are hardly ever heard without a mistake.
const WORDS: usize = 9;
/// The second is for a chorus that several songs have, or for a mistake in the first.
const MOST: usize = 2;
/// Longer than this and it is not one phrase.
const LONGEST: f64 = 8.0;
/// Shorter words than so many letters together tell little.
const LETTERS_TOLD: f32 = 30.0;
/// Below this it is a mumble, and nothing would be found by it.
const SURE: f32 = 0.85;

struct Word {
    from: usize,
    text: String,
    sure: f32,
}

/// The words as the model hears them, without any text.
fn words(heard: &Heard) -> Vec<Word> {
    let signs: Vec<char> = LETTERS.chars().collect();
    let mut out: Vec<Word> = Vec::new();
    let mut before = SIGNS - 1;
    let mut begins = true;
    for (row, chances) in heard.rows().enumerate() {
        let (sign, chance) = likeliest(chances);
        if sign == 0 {
            begins = true;
        } else if sign != before && sign != SIGNS - 1 {
            if std::mem::take(&mut begins) {
                out.push(Word { from: row, text: String::new(), sure: 0.0 });
            }
            if let Some(word) = out.last_mut() {
                word.text.push(signs[sign]);
                word.sure += chance.exp();
            }
        }
        before = sign;
    }
    for word in &mut out {
        word.sure /= word.text.chars().count() as f32;
    }
    out
}

/// A word in the letters of two alphabets was not understood.
fn is_plain(word: &str) -> bool {
    word.chars().all(|c| c.is_ascii()) || word.chars().all(|c| !c.is_ascii_alphabetic())
}

/// The clearest phrases of a song, far from each other; none when nothing is clear.
pub fn phrases(heard: &Heard) -> Vec<String> {
    let words = words(heard);
    let rate = |(at, phrase): (usize, &[Word])| {
        let secs = (phrase[WORDS - 1].from - phrase[0].from) as f64 * ROW_SECS;
        let told: HashSet<&str> = phrase
            .iter()
            .map(|word| word.text.as_str())
            .filter(|word| word.chars().count() > 1 && is_plain(word))
            .collect();
        let letters: usize = told.iter().map(|word| word.chars().count()).sum();
        let sure = phrase.iter().map(|word| word.sure).sum::<f32>() / WORDS as f32
            * (told.len() as f32 / (WORDS - 1) as f32).min(1.0)
            * (letters as f32 / LETTERS_TOLD).min(1.0);
        (secs <= LONGEST && sure >= SURE).then_some((sure, at))
    };
    let mut rated: Vec<(f32, usize)> = words.windows(WORDS).enumerate().filter_map(rate).collect();
    rated.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut chosen: Vec<usize> = Vec::new();
    for (_, at) in rated {
        if chosen.len() < MOST && chosen.iter().all(|other| at.abs_diff(*other) >= WORDS * 2) {
            chosen.push(at);
        }
    }
    let text = |at: usize| words[at..at + WORDS].iter().map(|word| word.text.as_str());
    chosen.into_iter().map(|at| text(at).collect::<Vec<_>>().join(" ")).collect()
}

#[cfg(test)]
mod tests {
    use super::super::align::tests::sung;
    use super::*;

    #[test]
    fn a_song_is_known_by_phrases_with_different_words() {
        let chorus = "да да да да да да да да да да да да ".repeat(4);
        let verse = "поезд медленно уходит в ночь на дальние огни вокзала";
        let other = "никто не помнит как звучал тот старый голос";
        let found = phrases(&sung(&format!("{chorus}{verse} {chorus}{other} {chorus}")));
        assert_eq!(found.len(), 2);
        assert!(found[0].contains("уходит в ночь на дальние огни"), "{found:?}");
        assert!(found[1].contains("не помнит как звучал тот старый"), "{found:?}");
    }

    #[test]
    fn a_hum_gives_no_phrases() {
        assert!(phrases(&sung(&"а.а.а.а.. м.м.м. ".repeat(20))).is_empty());
        assert!(phrases(&sung("...")).is_empty());
    }
}
