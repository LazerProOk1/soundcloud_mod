//! Finds where the words of a text are sung, by how likely every letter is at every moment.

use std::ops::Range;

use super::helper::{Heard, LETTERS, ROW_SECS, SIGNS};

const SPACE: u8 = 0;
const APOSTROPHE: u8 = 1;
/// "No letter here": the last sign.
const BLANK: u8 = SIGNS as u8 - 1;
/// Between two lines anything may sound. That costs this much more than the likeliest letter, or
/// the words would be left for noise.
const NOISE: f32 = 1.5;
/// Letters this far behind the others, if hardly heard at all, are taken from what sounds next.
const APART: usize = (0.5 / ROW_SECS) as usize;
pub const FAINT: f32 = 0.3;
/// Seconds between a sound that was taken for the beginning of a line and the rest of the line.
const BEFORE: f64 = 0.25;
/// Seconds left for each letter of a word that was not heard.
const LETTER: f64 = 0.08;
/// Every row that a line takes outside of the time the text gives it costs this much.
const ASTRAY: f32 = 0.3;
/// A line nobody sings may be left out, for this price.
pub const SKIP: f32 = 10.0;
const NEVER: f32 = -1e9;

/// A word of the text and where it was heard.
#[derive(Clone, Debug, PartialEq)]
pub struct Word {
    /// Its place in the line, in characters of `str`.
    pub text: Range<usize>,
    /// Seconds from the start of the recording.
    pub start: f64,
    pub end: f64,
    /// How likely its letters are there, from 0 to 1.
    pub sure: f32,
    /// The first and the last row of every letter, and how likely it is.
    letters: Vec<(usize, usize, f32)>,
}

/// Rows a line may be sung in.
pub struct Room {
    pub all: Range<usize>,
    /// Those that the text gives it.
    pub own: Range<usize>,
}

/// A text as the model spells it.
#[derive(Default)]
pub struct Spelled {
    signs: Vec<u8>,
    words: Vec<Spelling>,
    /// Where the parts that may be left out begin, in signs: lines, and what is in brackets.
    begins: Vec<usize>,
}

struct Spelling {
    line: usize,
    text: Range<usize>,
    signs: Range<usize>,
}

fn sign(c: char) -> Option<u8> {
    let c = match c {
        'ё' => 'е',
        '’' => '\'',
        c => c,
    };
    (c != '\u{2581}').then(|| LETTERS.chars().position(|l| l == c)).flatten().map(|i| i as u8)
}

pub fn spell<'a>(lines: impl IntoIterator<Item = &'a str>) -> Spelled {
    let mut text = Spelled::default();
    for (row, line) in lines.into_iter().enumerate() {
        let mut begun = false;
        for part in line.split_whitespace() {
            // An echo or a shout behind the line is often too quiet to be heard.
            if part.starts_with('(') {
                begun = false;
            }
            let signs: Vec<u8> =
                part.chars().flat_map(char::to_lowercase).filter_map(sign).collect();
            // Quotation marks around a word are not sung.
            let Some(first) = signs.iter().position(|&s| s != APOSTROPHE) else { continue };
            let last = signs.iter().rposition(|&s| s != APOSTROPHE).unwrap_or(first);
            if begun {
                text.signs.push(SPACE);
            } else {
                text.begins.push(text.signs.len());
                begun = true;
            }
            let from = part.as_ptr() as usize - line.as_ptr() as usize;
            let start = text.signs.len();
            text.signs.extend(&signs[first..=last]);
            text.words.push(Spelling {
                line: row,
                text: from..from + part.len(),
                signs: start..text.signs.len(),
            });
            if part.ends_with(')') {
                begun = false;
            }
        }
    }
    text
}

impl Spelled {
    pub fn words(&self) -> usize {
        self.words.len()
    }

    pub fn letters(&self) -> usize {
        self.words.iter().map(|word| word.signs.len()).sum()
    }

    /// Whether a state may follow the one before the previous: two different signs need no blank
    /// between them.
    fn may_skip(&self, state: usize) -> bool {
        state >= 3 && state % 2 == 1 && self.signs[state / 2] != self.signs[state / 2 - 1]
    }

    /// The states of a way through the text: blank, sign, blank, sign … blank.
    fn states(&self) -> Vec<u8> {
        let mut states = vec![BLANK; 2 * self.signs.len() + 1];
        for (i, &sign) in self.signs.iter().enumerate() {
            states[2 * i + 1] = sign;
        }
        states
    }

    /// The likeliest way through the whole text, line by line. A line that was left out, for the
    /// price of `skip`, has no words.
    pub fn align(&self, heard: &Heard, skip: f32) -> Vec<Vec<Word>> {
        self.align_near(heard, skip, &[])
    }

    /// The same for lines whose places are known: `near` has the room of each one.
    pub fn align_near(&self, heard: &Heard, skip: f32, near: &[Room]) -> Vec<Vec<Word>> {
        let rows = self.words.last().map_or(0, |word| word.line + 1);
        let mut lines = vec![Vec::new(); rows];
        if heard.len() == 0 || rows == 0 {
            return lines;
        }
        const JUMP: u8 = 3;
        let states = self.states();
        let count = states.len();
        // Where a line begins, and the end: here noise may sound, and from here lines may be left out.
        let gates: Vec<usize> = self.begins.iter().map(|&b| 2 * b).chain([count - 1]).collect();
        let skips: Vec<bool> = (0..count).map(|s| self.may_skip(s)).collect();
        let mut rooms = vec![0..usize::MAX; count];
        let mut own = rooms.clone();
        for (i, word) in self.words.iter().enumerate() {
            if let Some(room) = near.get(word.line) {
                let (first, end) = (2 * word.signs.start + 1, 2 * word.signs.end);
                rooms[first..end].fill(room.all.clone());
                // With the pause before it: a short word far from its line would cost almost nothing.
                let before = self.words[..i].last().filter(|before| before.line == word.line);
                own[before.map_or(first, |word| 2 * word.signs.end)..end].fill(room.own.clone());
            }
        }
        // The step that led to every state in every row, and for jumps the gate they began at.
        let mut steps = vec![0u8; heard.len() * count];
        let mut jumps = vec![0u16; heard.len() * gates.len()];
        let mut best = vec![NEVER; count];
        let mut next = vec![NEVER; count];
        for (i, &gate) in gates.iter().enumerate() {
            best[gate] = if i == 0 { 0.0 } else { -skip };
        }
        for (t, row) in heard.rows().enumerate() {
            let steps = &mut steps[t * count..][..count];
            if t > 0 {
                for s in 0..count {
                    let mut top = (best[s], 0);
                    if s > 0 && best[s - 1] > top.0 {
                        top = (best[s - 1], 1);
                    }
                    if skips[s] && best[s - 2] > top.0 {
                        top = (best[s - 2], 2);
                    }
                    (next[s], steps[s]) = top;
                }
                let mut top = (NEVER, 0);
                for (i, &gate) in gates.iter().enumerate() {
                    let own = next[gate];
                    if top.0 - skip > own {
                        next[gate] = top.0 - skip;
                        steps[gate] = JUMP;
                        jumps[t * gates.len() + i] = top.1;
                    }
                    if own >= top.0 {
                        top = (own, i as u16);
                    }
                }
                std::mem::swap(&mut best, &mut next);
            }
            let noise = row.iter().copied().fold(NEVER, f32::max) - NOISE;
            let places = states.iter().zip(rooms.iter().zip(&own));
            for (value, (&state, (room, own))) in best.iter_mut().zip(places) {
                *value += if room.contains(&t) { row[state as usize] } else { NEVER };
                *value -= if own.contains(&t) { 0.0 } else { ASTRAY };
            }
            for &gate in &gates {
                best[gate] += noise.max(row[BLANK as usize]) - row[BLANK as usize];
            }
        }
        let last = gates.len() - 1;
        let end = |i: usize| best[gates[i]] - if i == last { 0.0 } else { skip };
        let mut state = gates[(0..=last).max_by(|&a, &b| end(a).total_cmp(&end(b))).unwrap_or(last)];
        // The first and the last row of every sign, and how likely it is at its best.
        let mut spans: Vec<Option<(usize, usize, f32)>> = vec![None; self.signs.len()];
        for (t, row) in heard.rows().enumerate().rev() {
            if state % 2 == 1 {
                let sure = row[states[state] as usize].exp();
                let span = spans[state / 2].get_or_insert((t, t, sure));
                *span = (t, span.1, span.2.max(sure));
            }
            let mut step = steps[t * count + state];
            if step == JUMP {
                let gate = gates.partition_point(|&g| g < state);
                state = gates[jumps[t * gates.len() + gate] as usize];
                step = steps[t * count + state];
            }
            state -= step as usize;
        }
        for word in &self.words {
            let mut sung: Vec<_> = spans[word.signs.clone()].iter().flatten().collect();
            let faint = |rest: &[&(usize, usize, f32)]| {
                rest.iter().map(|s| s.2).sum::<f32>() < FAINT * rest.len() as f32
            };
            let stray = (1..sung.len()).find(|&i| sung[i].0 > sung[i - 1].1 + APART && faint(&sung[i..]));
            sung.truncate(stray.unwrap_or(sung.len()));
            let (Some(from), Some(to)) = (sung.first(), sung.last()) else { continue };
            lines[word.line].push(Word {
                text: word.text.clone(),
                start: from.0 as f64 * ROW_SECS,
                end: (to.1 + 1) as f64 * ROW_SECS,
                sure: sung.iter().map(|s| s.2).sum::<f32>() / word.signs.len() as f32,
                letters: sung.iter().map(|&&letter| letter).collect(),
            });
        }
        lines
    }

    /// How well any stretch of the text explains a piece of the song.
    fn explains(&self, piece: &Heard) -> f32 {
        let states = self.states();
        let skips: Vec<bool> = (0..states.len()).map(|s| self.may_skip(s)).collect();
        let mut best = vec![0.0f32; states.len()];
        for (t, row) in piece.rows().enumerate() {
            if t > 0 {
                // From the end, so that what a state is compared with is still of the row before.
                for s in (1..states.len()).rev() {
                    let mut top = best[s].max(best[s - 1]);
                    if skips[s] {
                        top = top.max(best[s - 2]);
                    }
                    best[s] = top;
                }
            }
            // Between two lines, and around them, the model hears a space.
            let quiet = row[BLANK as usize].max(row[SPACE as usize]);
            for (value, &state) in best.iter_mut().zip(&states) {
                *value += if state == BLANK { quiet } else { row[state as usize] };
            }
        }
        best.into_iter().fold(f32::NEG_INFINITY, f32::max)
    }

    /// How much worse the text explains the pieces than letters put freely, for every letter heard.
    /// The less, the likelier it is the text of this song.
    pub fn cost(&self, pieces: &[Heard]) -> f32 {
        let loss: f32 = pieces.iter().map(|p| free(p) - self.explains(p)).sum();
        loss / pieces.iter().map(letters).sum::<usize>().max(1) as f32
    }
}

/// The words of a line without what was taken for its beginning in the silence before it, where the
/// search finds letters that the voice swallowed. Those less likely than `sure` that stand apart
/// before the others are dropped, and such words go right before the first one that was heard.
pub fn gather(found: &[Word], sure: f32) -> Vec<Word> {
    let mut words = found.to_vec();
    for word in &mut words {
        let letters = &word.letters;
        let rows = |i: usize| letters[i].0 - letters[i - 1].1;
        let faint = |i: usize| letters[..i].iter().map(|l| l.2).sum::<f32>() < sure * i as f32;
        let own = (1..letters.len()).rfind(|&i| rows(i) as f64 * ROW_SECS > BEFORE && faint(i));
        if let Some(own) = own {
            word.start += (letters[own].0 - letters[0].0) as f64 * ROW_SECS;
            word.letters.drain(..own);
        }
    }
    let unheard = words.iter().take_while(|word| word.sure < sure).count();
    let apart = |&i: &usize| words[i].start > words[i - 1].end + BEFORE;
    let first = (1..words.len().min(unheard + 1)).rfind(apart).unwrap_or(0);
    for i in (0..first).rev() {
        let next = words[i + 1].start;
        let word = &mut words[i];
        word.start = word.start.max(next - LETTER * found[i].letters.len() as f64);
        word.end = next;
    }
    words
}

pub fn likeliest(row: &[f32]) -> (usize, f32) {
    let better = |a: (usize, f32), b: (usize, f32)| if b.1 > a.1 { b } else { a };
    row.iter().copied().enumerate().fold((0, NEVER), better)
}

fn free(piece: &Heard) -> f32 {
    piece.rows().map(|row| likeliest(row).1).sum()
}

/// How sure the model is of what it hears in a piece, from 0 to 1. A language it does not know
/// sounds like a mumble.
pub fn clear(piece: &Heard) -> f32 {
    let sung = piece.rows().map(|row| likeliest(row)).filter(|(sign, _)| *sign != BLANK as usize);
    let (sum, count) = sung.fold((0.0, 0.0), |(sum, count), (_, p)| (sum + p.exp(), count + 1.0));
    sum / f32::max(count, 1.0)
}

/// How many letters are heard in a piece without any text.
pub fn letters(piece: &Heard) -> usize {
    let mut before = usize::MAX;
    let mut count = 0;
    for row in piece.rows() {
        let sign = likeliest(row).0;
        count += usize::from(sign != before && sign != BLANK as usize);
        before = sign;
    }
    count
}

/// Pieces of the song where the most is sung, one from each half: enough to tell texts apart.
pub fn telling(heard: &Heard) -> Vec<Heard> {
    const PIECE: usize = (25.0 / ROW_SECS) as usize;
    const FEW: usize = 25;
    let starts = (0..heard.len().saturating_sub(PIECE).max(1)).step_by(PIECE / 2);
    let pieces: Vec<_> = starts
        .map(|from| {
            let piece = heard.part(from, PIECE);
            (letters(&piece), from, piece)
        })
        .collect();
    let (first, second): (Vec<_>, Vec<_>) =
        pieces.into_iter().partition(|(_, from, _)| from * 2 < heard.len());
    [first, second]
        .into_iter()
        .filter_map(|half| half.into_iter().max_by_key(|(count, from, _)| (*count, *from)))
        .filter(|(count, ..)| *count >= FEW)
        .map(|(.., piece)| piece)
        .collect()
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A recording where exactly these letters are heard, each for a row, with silence between them.
    pub fn sung(text: &str) -> Heard {
        let mut rows = Vec::new();
        let mut row = |sign: usize| {
            rows.extend((0..SIGNS).map(|i| if i == sign { -0.05f32 } else { -7.0 }));
        };
        for c in text.chars() {
            match c {
                '.' => row(BLANK as usize),
                ' ' => row(SPACE as usize),
                c => row(sign(c).unwrap() as usize),
            }
        }
        Heard::from_rows(rows)
    }

    /// A row of silence where one letter is a little likelier than the others.
    fn hint(letter: char, likely: f32) -> Heard {
        let mut row = [-7.0; SIGNS];
        row[BLANK as usize] = -0.2;
        row[sign(letter).unwrap() as usize] = likely;
        Heard::from_rows(row.to_vec())
    }

    fn starts(lines: &[Vec<Word>]) -> Vec<Vec<usize>> {
        let row = |w: &Word| (w.start / ROW_SECS).round() as usize;
        lines.iter().map(|line| line.iter().map(row).collect()).collect()
    }

    #[test]
    fn words_are_found_where_they_sound() {
        let text = spell(["Тёплый дом", "", "it's Late"]);
        let found = text.align(&sung("...теплый.. дом......it's...late.."), SKIP);
        assert_eq!(starts(&found), [vec![3, 12], vec![], vec![21, 28]]);
        assert_eq!((found[2][1].text.clone(), found[2][0].text.clone()), (5..9, 0..4));
        assert!((found[0][0].end - 9.0 * ROW_SECS).abs() < 1e-9);
        assert!(found.iter().flatten().all(|w| w.sure > 0.9));
    }

    #[test]
    fn a_line_nobody_sings_is_left_out() {
        let text = spell(["тихо падает снег", "никто не поет эту строку", "белый на крыше"]);
        let found = text.align(&sung("..тихо падает снег...белый на крыше.."), SKIP);
        assert_eq!(found.iter().map(Vec::len).collect::<Vec<_>>(), [3, 0, 3]);
        assert_eq!(starts(&found)[2], [21, 27, 30]);
    }

    #[test]
    fn an_echo_nobody_hears_does_not_take_its_line_away() {
        let text = spell(["(эй, да) тихо падает", "снег (он падает, ай) идет"]);
        let found = text.align(&sung("..тихо падает...снег..идет.."), SKIP);
        assert_eq!(starts(&found), [[2, 7], [16, 22]]);
    }

    #[test]
    fn a_word_does_not_reach_for_letters_far_behind_it() {
        // The end of the word was not heard; something like it sounds in the next line.
        let mut heard = sung(".карт..................");
        heard.add(&hint('о', -2.0));
        heard.add(&sung(".."));
        let found = spell(["картон"]).align(&heard, SKIP);
        assert!((found[0][0].end - 5.0 * ROW_SECS).abs() < 1e-9, "{}", found[0][0].end);
    }

    #[test]
    fn a_line_does_not_begin_with_a_sound_in_the_silence_before_it() {
        // The first letter sounds a little a second before the others.
        let begins = |letter: char, likely: f32, others: &str, text: &str| {
            let mut heard = sung("...");
            heard.add(&hint(letter, likely));
            heard.add(&sung(&(".".repeat(24) + others + "..")));
            let found = spell([text]).align(&heard, SKIP);
            starts(&[found[0].clone(), gather(&found[0], 0.1)])
        };
        let first_word = begins('я', -4.0, "иду домой", "я иду домой");
        assert_eq!(first_word, [[3, 28, 32], [26, 28, 32]]);
        let first_letter = begins('н', -4.0, "очь на дворе", "ночь на дворе");
        assert_eq!(first_letter, [[3, 32, 35], [28, 32, 35]]);
        let softly = begins('я', -1.5, "иду домой", "я иду домой");
        assert_eq!(softly, [[3, 28, 32], [3, 28, 32]]);
    }

    #[test]
    fn a_word_that_is_not_heard_stays_in_the_time_of_its_line() {
        let mut heard = sung("...");
        heard.add(&hint('я', -6.0));
        heard.add(&sung(&(".".repeat(24) + "иду домой..")));
        let text = spell(["я иду домой"]);
        assert_eq!(starts(&text.align(&heard, SKIP)), [[3, 28, 32]]);
        let near = [Room { all: 0..40, own: 25..40 }];
        let begins = starts(&text.align_near(&heard, SKIP, &near))[0][0];
        assert!((25..28).contains(&begins), "{begins}");
    }

    #[test]
    fn a_word_is_known_in_the_letters_of_the_other_alphabet() {
        let found = spell(["Ridin' это party"]).align(&sung("..риdiн.это..парти."), SKIP);
        assert_eq!(starts(&found), [[2, 8, 13]]);
        assert!(found[0].iter().all(|word| word.sure > 0.6));
    }

    #[test]
    fn twice_the_same_letter_needs_a_pause() {
        let found = spell(["анна"]).align(&sung(".ан.на."), SKIP);
        assert_eq!(starts(&found), [[1]]);
        assert!(found[0][0].sure > 0.9);
    }

    #[test]
    fn the_right_text_costs_less() {
        let heard = [sung("тихо.падает снег.белый на крыше")];
        let right = spell(["и кто то", "тихо падает снег", "белый на крыше", "и так всегда"]);
        let wrong = spell(["дальние огни горят", "поезд ушел на юг", "и никого вокруг"]);
        assert!(right.cost(&heard) < 0.5);
        assert!(wrong.cost(&heard) > 3.0);
    }

    #[test]
    fn a_text_without_letters_of_the_model_has_no_words() {
        let text = spell(["東京", "♪ — !"]);
        assert_eq!(text.words(), 0);
        assert!(text.align(&sung("...."), SKIP).is_empty());
    }
}
