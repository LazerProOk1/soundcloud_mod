//! Turns what was heard into times for the lines of a text, and tells whether to believe them.

use serde::{Deserialize, Serialize};

use super::align::{clear, gather, letters, spell, telling, Room, Spelled, Word, FAINT, SKIP};
use super::helper::{Heard, ROW_SECS};
use super::phrases::phrases;

/// So near to its place a line counts as being there: people time lines by ear.
const NEAR: f64 = 0.35;
/// A line heard farther from its place than this was taken for another one.
const FAR: f64 = 1.5;
/// A cut in the recording must put at least this many lines right.
const CUT: u32 = 4;
/// Fewer lines or words than this fall into place by chance.
const FEW: usize = 8;
/// Above this cost the song has other words.
const FOREIGN: f32 = 3.5;
/// Above this cost a text whose lines are not found either is of another recording.
const OTHER: f32 = 2.25;
/// Letters a text needs to be compared with others.
const SHORT: usize = 60;
/// The model hears where a letter begins; the last one of a word still sounds for about so long.
const RINGS: f64 = 0.25;
/// Seconds a line nobody heard stands before the first or after the last one.
const PAUSE: f64 = 3.0;
/// A line that was not heard may begin this much before the time it should have.
const EARLY: f64 = 0.6;
/// No line lasts longer.
const LONGEST: f64 = 12.0;
/// Around its own place a line is hardly ever left out: this is the price.
const CLOSE_SKIP: f32 = 40.0;
/// A line is sung no farther from its place than this.
const ASIDE: f64 = 1.0;
/// A line that ends this near to the end of what was heard so far may go on after it.
const CUT_OFF: f64 = 1.0;
/// A recording hardly ever begins later in the text than this.
const LATE_START: f64 = 30.0;
/// Above this a line is sung for sure, wherever it stands in the text.
const CLEAR: f32 = 0.45;
/// Above this cost other words are sung in the place of a line, not its own.
const OTHER_LINE: f32 = 2.8;
/// Fewer letters than this say nothing about whose words they are.
const TELLS: usize = 10;
/// Below this the model does not know the language, or hears nothing distinct.
const CLEAR_VOICE: f32 = 0.8;
/// The same for a whole song.
const CLEAR_SONG: f32 = 0.85;
/// How much it tells against a line that nobody is heard in its place, and against an echo.
const QUIET: f32 = 0.5;
const NO_ECHO: f32 = 0.7;
/// What it costs to begin or to end leaving out lines: this makes it at least three or four.
const TURN: f32 = 1.4;
/// A line that looks like a name and costs more than this only tells who sings next.
const NAME: f32 = 3.2;
/// A break at least this long is listened to once more for lines that the text does not have there.
const SILENCE: f64 = 5.0;
/// Nothing of the line may be left out.
const WHOLE: f32 = 1e6;
/// With fewer letters a second than this nobody sings in the whole song.
const SILENT: f64 = 0.08;
/// Below this the words of such a line are noise.
const CLOSE_SURE: f32 = 0.1;
/// A line without a time is looked for between its neighbours if it has at least this long there.
/// If it is not heard even so, it is shown only with this much room.
const TIGHT: f64 = 0.5;
const LOOSE: f64 = 1.0;
/// Below this a letter is hardly likelier than silence.
const UNHEARD: f32 = 0.05;
/// A line begins later than it seems only if that is this much nearer to its time in the text.
const CLOSER: f64 = 0.2;

#[derive(Deserialize)]
pub struct Line {
    pub text: String,
    /// Seconds in the recording the text was timed to; none in a text without times.
    pub time: Option<f64>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Sung {
    pub text: String,
    /// Seconds from the start of the line.
    pub start: f64,
    pub end: f64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Placed {
    /// Seconds in the recording that was heard.
    pub time: f64,
    /// Where the times of the text put it, without a listener's slips but without the voice too.
    pub by_text: f64,
    /// Empty when the line itself was not heard.
    pub words: Vec<Sung>,
    /// How likely its letters are there, from 0 to 1.
    #[serde(skip)]
    pub sure: f32,
}

/// A line of the text sung where the text does not have it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Again {
    pub line: usize,
    #[serde(flatten)]
    pub placed: Placed,
}

#[derive(Serialize, Debug)]
pub struct Place {
    /// Which of the texts it is.
    pub text: usize,
    /// How much slower the recording is than the one the text was timed to.
    pub pace: f64,
    /// For every line of the text; none for one that is not in this recording.
    pub lines: Vec<Option<Placed>>,
    /// Lines sung once more, or in another order than in the text.
    pub again: Vec<Again>,
}

/// What the voice says about the texts it was asked about.
#[derive(Serialize, Debug)]
pub struct Answer {
    /// None when it does not tell.
    pub place: Option<Place>,
    /// Other words are sung here than those of the only text.
    pub other: bool,
    /// Nobody sings in the song.
    pub silent: bool,
    /// What is heard best, to look for the song by it. Only when the place is not known.
    pub phrases: Vec<String>,
}

pub fn answer(heard: &Heard, texts: &[Vec<Line>]) -> Answer {
    let place = find(heard, texts);
    let other = place.is_none() && texts.len() == 1 && is_foreign(heard, &texts[0]);
    let phrases = if place.is_none() { phrases(heard) } else { vec![] };
    let silent = (letters(heard) as f64) < SILENT * heard.len() as f64 * ROW_SECS;
    Answer { place, other, silent, phrases }
}

/// A text the voice does not confirm may still be the right one: singing is not always clear. This
/// one has almost nothing in common with what is clear.
fn is_foreign(heard: &Heard, lines: &[Line]) -> bool {
    let pieces = telling(heard);
    let text = spell(lines.iter().map(|l| l.text.as_str()));
    !pieces.is_empty() && text.words() >= FEW && text.cost(&pieces) > OTHER
}

/// Where a text belongs, by the beginning of the song alone. What comes later stands where the
/// times of the text put it, without words.
pub fn early(heard: &Heard, lines: &[Line]) -> Option<Place> {
    let (pace, lines) = place(heard, lines, false)?;
    Some(Place { text: 0, pace, lines, again: vec![] })
}

/// The text of the song among several, or the only one, if the voice confirms it.
pub fn find(heard: &Heard, texts: &[Vec<Line>]) -> Option<Place> {
    let place = |text: usize| {
        let lines = &texts[text];
        let placed = place(heard, lines, true);
        let known = placed.is_some();
        let (pace, placed) = placed.unwrap_or_else(|| (1.0, vec![None; lines.len()]));
        let again = in_breaks(heard, lines, &placed);
        (known || again.len() >= FEW).then_some(Place { text, pace, lines: placed, again })
    };
    if texts.len() == 1 {
        return place(0);
    }
    let pieces = telling(heard);
    if pieces.is_empty() {
        return None;
    }
    let mut likely: Vec<(f32, usize)> = texts
        .iter()
        .enumerate()
        .filter(|(_, lines)| lines.iter().map(|l| l.text.chars().count()).sum::<usize>() > SHORT)
        .map(|(i, lines)| (spell(lines.iter().map(|l| l.text.as_str())).cost(&pieces), i))
        .filter(|(cost, _)| *cost <= FOREIGN)
        .collect();
    likely.sort_by(|a, b| a.0.total_cmp(&b.0));
    likely.into_iter().take(2).find_map(|(_, i)| place(i))
}

/// `whole`: the song was heard to its end.
fn place(heard: &Heard, lines: &[Line], whole: bool) -> Option<(f64, Vec<Option<Placed>>)> {
    let text = spell(lines.iter().map(|l| l.text.as_str()));
    if text.words() < FEW {
        return None;
    }
    let secs = heard.len() as f64 * ROW_SECS;
    // The same words often come back later in the song, and here it is only beginning.
    let near = |line: &&Line| whole || line.time.is_some_and(|time| time < secs + LATE_START);
    let text = spell(lines.iter().take_while(near).map(|l| l.text.as_str()));
    let mut found = text.align(heard, SKIP);
    found.resize(lines.len(), Vec::new());
    for (line, words) in lines.iter().zip(&mut found) {
        if has_beginning(line, words) {
            *words = gather(words, UNHEARD);
        } else {
            words.clear();
        }
    }
    if lines.iter().all(|l| l.time.is_some()) {
        // The line that is being sung where the sound ends was squeezed into what is left.
        let cut = found.iter_mut().rev().find(|words| !words.is_empty()).filter(|_| !whole);
        if let Some(words) = cut.filter(|words| words[words.len() - 1].end > secs - CUT_OFF) {
            words.clear();
        }
        let (pace, mut placed) = by_times(lines, &found, secs, whole)?;
        leave_out(heard, lines, &mut placed);
        settle(heard, lines, &mut placed);
        listen_closer(heard, lines, &mut placed, whole);
        if whole {
            give_way(heard, lines, &text, pace, &mut placed);
        }
        Some((pace, placed))
    } else if !whole {
        None
    } else {
        let sure = found.iter().flatten().filter(|w| w.sure > 0.5).count();
        if sure * 2 < text.words() {
            return None;
        }
        let mut placed = by_neighbours(lines, &found, secs);
        listen_closer(heard, lines, &mut placed, whole);
        let mut next = secs;
        for place in placed.iter_mut().rev() {
            let Some(line) = place else { continue };
            let room = next - line.time;
            next = line.time;
            if line.words.is_empty() && room < LOOSE {
                *place = None;
            }
        }
        Some((1.0, placed))
    }
}

/// Whether the words are more than an echo of the line: only what is in brackets may be missing
/// before them.
fn has_beginning(line: &Line, words: &[Word]) -> bool {
    let before = words.first().map_or("", |word| &line.text[..word.text.start]);
    before.starts_with('(') || !before.chars().any(char::is_alphabetic)
}

/// Takes out the lines that are not sung in this recording: other words are heard in their places,
/// or nobody sings there. One line may be sung badly, so only several in a row tell.
fn leave_out(heard: &Heard, lines: &[Line], placed: &mut [Option<Placed>]) {
    let mut on: Vec<(usize, f64)> =
        placed.iter().enumerate().filter_map(|(i, p)| Some((i, p.as_ref()?.by_text))).collect();
    let row = |secs: f64| (secs / ROW_SECS) as usize;
    // A voice that is hardly heard anywhere in the song may be singing in the quiet places too, and
    // so may one in a language that the model does not know.
    let known = |c: char| !c.is_alphabetic() || c.is_ascii() || is_cyrillic(c);
    let known =
        clear(heard) > CLEAR_SONG && on.iter().all(|&(i, _)| lines[i].text.chars().all(known));
    if known {
        for (k, &(i, from)) in on.iter().enumerate() {
            let next = on.get(k + 1).map_or(f64::INFINITY, |next| next.1);
            let piece = heard.part(row(from), row(next.min(from + LONGEST) - from));
            if is_name(&lines[i].text) && !is_heard(&lines[i].text, piece) {
                placed[i] = None;
            }
        }
        on.retain(|&(i, _)| placed[i].is_some());
    }
    let text = |k: usize| on.get(k).map_or("", |&(i, _)| lines[i].text.as_str());
    let quiet = if known { QUIET } else { 0.0 };
    // For every line: how much better it is out than in.
    let out: Vec<f32> = on
        .iter()
        .enumerate()
        .map(|(k, &(i, from))| {
            let next = on.get(k + 1).map_or(f64::INFINITY, |next| next.1);
            let piece = heard.part(row(from), row(next.min(from + LONGEST) - from));
            let own = spell([text(k)]);
            let (sung, written) = (letters(&piece), own.letters());
            if written == 0 || piece.len() == 0 {
                return 0.0;
            }
            let piece = [piece];
            if sung * 5 < written {
                let has_words = placed[i].as_ref().is_some_and(|p| !p.words.is_empty());
                return match text(k).starts_with('(') {
                    _ if has_words => -1.0,
                    true => NO_ECHO,
                    false => quiet,
                };
            }
            // People are not exact: a neighbour may be sung here in part.
            let near = spell([k.checked_sub(1).map_or("", text), text(k), text(k + 1)]);
            let off = (near.cost(&piece) - OTHER_LINE).clamp(-1.0, 1.0);
            // A number is heard as words.
            let tells = sung >= TELLS && !text(k).contains(|c: char| c.is_ascii_digit());
            if off > 0.0 && !(tells && clear(&piece[0]) > CLEAR_VOICE) { 0.0 } else { off }
        })
        .collect();
    // The likeliest way through the two states, in and out.
    let mut best = [0.0f32, -TURN];
    let mut from = Vec::with_capacity(out.len());
    for gain in &out {
        let stay = [best[0] >= best[1] - TURN, best[1] >= best[0] - TURN];
        let turned = [best[1] - TURN, best[0] - TURN];
        best = [
            if stay[0] { best[0] } else { turned[0] },
            if stay[1] { best[1] } else { turned[1] } + gain,
        ];
        from.push(stay);
    }
    let mut state = usize::from(best[1] - TURN > best[0]);
    for (k, stay) in from.iter().enumerate().rev() {
        if state == 1 {
            placed[on[k].0] = None;
        }
        if !stay[state] {
            state = 1 - state;
        }
    }
}

/// Whether a name is among the sounds of its place.
fn is_heard(name: &str, piece: Heard) -> bool {
    let own = spell([name]);
    let is_silent = letters(&piece) * 5 < own.letters();
    let is_clear = clear(&piece) > CLEAR_VOICE;
    !is_silent && !(is_clear && own.cost(&[piece]) > NAME)
}

/// "Travie McCoy": some texts name the singer in a line of its own, as if it were sung.
fn is_name(line: &str) -> bool {
    let words: Vec<&str> = line.split_whitespace().collect();
    (2..=4).contains(&words.len())
        && words.iter().all(|word| {
            word.starts_with(char::is_uppercase)
                && word.chars().all(|c| c.is_alphabetic() || "'’.-".contains(c))
        })
}

fn is_cyrillic(c: char) -> bool {
    ('\u{400}'..='\u{4ff}').contains(&c)
}

/// Finds the words of all lines anew, each only around its place: far from it the same words are
/// sung in another line.
fn settle(heard: &Heard, lines: &[Line], placed: &mut [Option<Placed>]) {
    let on: Vec<(usize, f64)> =
        placed.iter().enumerate().filter_map(|(i, p)| Some((i, p.as_ref()?.by_text))).collect();
    let row = |secs: f64| (secs.max(0.0) / ROW_SECS) as usize;
    let near: Vec<_> = on
        .iter()
        .enumerate()
        .map(|(k, &(i, at))| {
            let next = on.get(k + 1).map_or(f64::INFINITY, |next| next.1);
            // `by_times` believes the voice up to `FAR` from the text, which is more than `ASIDE`.
            let heard = placed[i].as_ref().filter(|p| !p.words.is_empty());
            let from = heard.map_or(at, |p| p.time).min(at - ASIDE);
            let to = next.min(at + LONGEST);
            Room { all: row(from)..row(to + ASIDE), own: row(at)..row(to) }
        })
        .collect();
    let text = spell(on.iter().map(|&(i, _)| lines[i].text.as_str()));
    let found = text.align_near(heard, CLOSE_SKIP, &near);
    for (&(i, by_text), words) in on.iter().zip(found) {
        let words = if has_beginning(&lines[i], &words) { words } else { vec![] };
        placed[i] = Some(if words.is_empty() {
            Placed { time: by_text, by_text, words: vec![], sure: 0.0 }
        } else {
            heard_line(&lines[i], &words, Some(by_text))
        });
    }
}

/// Looks once more for the lines that were not heard, now that their places are known: there is no
/// other text to take the sound for.
fn listen_closer(heard: &Heard, lines: &[Line], placed: &mut [Option<Placed>], whole: bool) {
    let secs = heard.len() as f64 * ROW_SECS;
    for i in 0..lines.len() {
        let Some(line) = placed[i].as_ref().filter(|p| p.words.is_empty()) else { continue };
        let (time, by_text) = (line.time, line.by_text);
        let before = placed[..i].iter().flatten().next_back();
        let sung = before.and_then(|p| Some(p.time + p.words.last()?.end - RINGS));
        let next = placed[i + 1..].iter().flatten().next().map_or(secs, |p| p.time);
        let from = ((time - EARLY).max(sung.unwrap_or(0.0)).max(0.0) / ROW_SECS) as usize;
        let to = (next.min(time + LONGEST) / ROW_SECS) as usize;
        if !whole && to.max(from) > heard.len() {
            break;
        }
        let part = heard.part(from, to.saturating_sub(from));
        let text = spell([lines[i].text.as_str()]);
        // An echo may still be left out, but not what the line begins with.
        let mut words = text.align(&part, CLOSE_SKIP).pop().unwrap_or_default();
        if words.is_empty() || !has_beginning(&lines[i], &words) {
            words = text.align(&part, WHOLE).pop().unwrap_or_default();
        }
        // In a place too short for the whole line only its echo is found.
        if !has_beginning(&lines[i], &words) || sureness(&words) < CLOSE_SURE {
            continue;
        }
        for word in &mut words {
            word.start += from as f64 * ROW_SECS;
            word.end += from as f64 * ROW_SECS;
        }
        placed[i] = Some(heard_line(&lines[i], &words, lines[i].time.and(Some(by_text))));
    }
}

/// Takes out lines that are not heard in their places, where others are heard clearly instead: a
/// remix repeats some lines and leaves out others. `in_breaks` then puts there what is sung.
fn give_way(
    heard: &Heard,
    lines: &[Line],
    text: &Spelled,
    pace: f64,
    placed: &mut [Option<Placed>],
) {
    let row = |secs: f64| (secs / ROW_SECS) as usize;
    let end = |p: &Placed| p.time + p.words.last().map_or(PAUSE, |word| word.end);
    let on: Vec<(usize, Placed)> =
        placed.iter().enumerate().filter_map(|(i, p)| Some((i, p.clone()?))).collect();
    let shift = |k: usize| Some(on[k].1.by_text - pace * lines[on[k].0].time?);
    let mut from = 0;
    for run in on.chunk_by(|a, b| (a.1.sure > CLEAR) == (b.1.sure > CLEAR)) {
        let (first, next) = (from, from + run.len());
        from = next;
        if run[0].1.sure > CLEAR {
            continue;
        }
        let start = first.checked_sub(1).map_or(0, |k| row(end(&on[k].1)));
        let stop = on.get(next).map_or(heard.len(), |(_, p)| row(p.time));
        let mut other = by_ear(heard, lines, text, start, stop);
        let in_place = |o: &Again| {
            run.iter().any(|(i, p)| *i == o.line && (p.time - o.placed.time).abs() < FAR)
        };
        other.retain(|o| !in_place(o));
        if other.is_empty() {
            continue;
        }
        let gone: Vec<bool> = (first..next)
            .map(|k| {
                let (i, line) = &on[k];
                let until = on.get(k + 1).map_or(f64::INFINITY, |(_, p)| p.time);
                let until = until.min(line.time + LONGEST);
                let taken = other.iter().any(|o| o.placed.time < until && line.time < end(&o.placed));
                let piece = heard.part(row(line.time), row(until - line.time));
                taken || letters(&piece) * 5 < spell([lines[*i].text.as_str()]).letters()
            })
            .collect();
        // Nothing but the times of the text puts the rest of them there, and those are wrong here.
        let steady = first > 0
            && next < on.len()
            && shift(first - 1).zip(shift(next)).is_some_and(|(a, b)| (a - b).abs() < NEAR);
        let all = !steady && gone.iter().filter(|&&gone| gone).count() * 2 >= run.len();
        for ((i, _), gone) in run.iter().zip(gone) {
            if gone || all {
                placed[*i] = None;
            }
        }
    }
}

/// Lines sung where nothing of the text was placed.
fn in_breaks(heard: &Heard, lines: &[Line], placed: &[Option<Placed>]) -> Vec<Again> {
    let text = spell(lines.iter().map(|l| l.text.as_str()));
    let row = |secs: f64| (secs / ROW_SECS) as usize;
    let mut from = 0;
    let mut out = Vec::new();
    for line in placed.iter().flatten() {
        out.extend(by_ear(heard, lines, &text, from, row(line.time)));
        from = row(line.time + line.words.last().map_or(PAUSE, |word| word.end));
    }
    out.extend(by_ear(heard, lines, &text, from, heard.len()));
    out
}

/// Lines of the text heard between `from` and `to`, wherever they stand in it: a chorus that comes
/// more often than in the text, or another order in another recording. Only several in a row count.
fn by_ear(heard: &Heard, lines: &[Line], text: &Spelled, from: usize, to: usize) -> Vec<Again> {
    let part = heard.part(from, to.saturating_sub(from));
    let mut out = Vec::new();
    if (part.len() as f64) * ROW_SECS < SILENCE {
        return out;
    }
    let clear = |(i, words): (usize, Vec<Word>)| {
        (sureness(&words) > CLEAR && has_beginning(&lines[i], &words)).then_some((i, words))
    };
    let sung: Vec<_> = text.align(&part, SKIP).into_iter().enumerate().filter_map(clear).collect();
    let row = |secs: f64| from + (secs / ROW_SECS) as usize;
    type Sung = (usize, Vec<Word>);
    let follows = |(a, first): &Sung, (b, next): &Sung| {
        b - a <= 2 && next[0].start - first[0].start < LONGEST
    };
    // A word or two are found anywhere.
    let tells = |run: &&[Sung]| run.iter().filter(|(_, words)| words.len() > 2).count() > 1;
    let mut at = from;
    for run in sung.chunk_by(follows).filter(tells) {
        out.extend(by_ear(heard, lines, text, at, row(run[0].1[0].start)));
        for (line, words) in run {
            let mut placed = heard_line(&lines[*line], words, None);
            placed.time += from as f64 * ROW_SECS;
            placed.by_text = placed.time;
            out.push(Again { line: *line, placed });
            at = row(words[words.len() - 1].end);
        }
    }
    if at > from {
        out.extend(by_ear(heard, lines, text, at, to));
    }
    out
}

fn sureness(words: &[Word]) -> f32 {
    words.iter().map(|word| word.sure).sum::<f32>() / words.len().max(1) as f32
}

/// Where a line begins if its first letters were hardly heard: a sound in the silence before it may
/// have been taken for them, or they are sung softly. The time of the text tells which; without it
/// only what is next to silence is dropped.
fn begin(words: &[Word], by_text: Option<f64>) -> Vec<Word> {
    let Some(by_text) = by_text else { return gather(words, UNHEARD) };
    let later = gather(words, FAINT);
    let off = |words: &[Word]| (words[0].start - by_text).abs();
    if off(&later) + CLOSER <= off(words) {
        later
    } else {
        words.to_vec()
    }
}

/// `by_text`: where the times of the text put the line, if it has them.
fn heard_line(line: &Line, words: &[Word], by_text: Option<f64>) -> Placed {
    let words = begin(words, by_text);
    let time = words[0].start;
    let sung = words.iter().enumerate().map(|(i, word)| {
        // What the model does not know, such as numbers, goes with the word before it.
        let from = if i == 0 { 0 } else { word.text.start };
        let next = words.get(i + 1);
        let to = next.map_or(line.text.len(), |next| next.text.start);
        let end = next.map_or(f64::INFINITY, |next| next.start).min(word.end + RINGS);
        Sung {
            text: line.text[from..to].to_string(),
            start: word.start - time,
            end: end - time,
        }
    });
    let by_text = by_text.unwrap_or(time);
    Placed { time, by_text, words: sung.collect(), sure: sureness(&words) }
}

/// The times of the text say how far apart its lines are, so the voice only has to say where they
/// all are, and slips of the voice show.
fn by_times(
    lines: &[Line],
    found: &[Vec<Word>],
    secs: f64,
    whole: bool,
) -> Option<(f64, Vec<Option<Placed>>)> {
    let times: Vec<f64> = lines.iter().filter_map(|l| l.time).collect();
    let heard: Vec<usize> = (0..lines.len()).filter(|&i| !found[i].is_empty()).collect();
    let points: Vec<(f64, f64)> = heard.iter().map(|&i| (times[i], found[i][0].start)).collect();
    let (pace, shifts) = course(&points)?;
    let off = |k: usize| (points[k].1 - pace * points[k].0 - shifts[k]).abs();
    let on = (0..points.len()).filter(|&k| off(k) < 0.5).count();
    // An upload is often only a part of the song: the other lines cannot be heard.
    let written = (0..lines.len())
        .filter(|&i| lines[i].text.chars().any(char::is_alphabetic))
        .filter(|&i| {
            let near = heard.partition_point(|&k| k < i).min(heard.len() - 1);
            (0.0..secs).contains(&(pace * times[i] + shifts[near]))
        })
        .count();
    if on < FEW || on * 10 < heard.len() * 4 || heard.len() * 10 < written * 3 {
        return None;
    }
    // Lines that were heard where they belong, and the shift there.
    let known: Vec<(usize, f64)> =
        (0..points.len()).filter(|&k| off(k) < FAR).map(|k| (heard[k], shifts[k])).collect();
    let mut placed: Vec<Option<Placed>> = vec![None; lines.len()];
    let mut before = f64::NEG_INFINITY;
    for i in 0..lines.len() {
        let after = known.partition_point(|&(k, _)| k < i);
        if let Some(&(_, shift)) = known.get(after).filter(|(k, _)| *k == i) {
            let line = heard_line(&lines[i], &found[i], Some(pace * times[i] + shift));
            before = line.time;
            placed[i] = Some(line);
            continue;
        }
        let gap = |k: &usize| (times[known[*k].0] - times[i]).abs();
        let near = [after.checked_sub(1), Some(after).filter(|&k| k < known.len())];
        let near = near.into_iter().flatten().min_by(|a, b| gap(a).total_cmp(&gap(b)))?;
        let (line, shift) = known[near];
        let time = found[line][0].start + (times[i] - times[line]) * pace;
        // What was cut out of the recording has no room between the lines that are left.
        let end = if whole { secs } else { f64::INFINITY };
        let next = known.get(after).map_or(end, |&(k, _)| found[k][0].start);
        if time > before && time < next && time > -NEAR {
            before = time;
            let by_text = (pace * times[i] + shift).max(0.0);
            placed[i] = Some(Placed { time: time.max(0.0), by_text, words: vec![], sure: 0.0 });
        }
    }
    Some((pace, placed))
}

/// A text without times: a line that was not heard stands between those that were.
fn by_neighbours(lines: &[Line], found: &[Vec<Word>], secs: f64) -> Vec<Option<Placed>> {
    let mut placed: Vec<Option<Placed>> = lines
        .iter()
        .zip(found)
        .map(|(line, words)| (!words.is_empty()).then(|| heard_line(line, words, None)))
        .collect();
    let mut from = 0;
    while from < lines.len() {
        if placed[from].is_some() {
            from += 1;
            continue;
        }
        let to = (from..lines.len()).find(|&i| placed[i].is_some()).unwrap_or(lines.len());
        let missing: Vec<usize> =
            (from..to).filter(|&i| lines[i].text.chars().any(char::is_alphabetic)).collect();
        let count = missing.len() as f64;
        let start = from.checked_sub(1).and_then(|i| found[i].last()).map(|w| w.end);
        let end = found.get(to).map(|words| words[0].start);
        let (start, step) = match (start, end) {
            (Some(start), Some(end)) => (start, (end - start) / count),
            (Some(start), None) => (start, PAUSE.min((secs - start) / count)),
            (None, end) => {
                let end = end.unwrap_or(secs);
                let step = PAUSE.min(end / count);
                (end - step * count, step)
            }
        };
        // No room for the lines: they are not sung here.
        if step >= TIGHT {
            for (n, &i) in missing.iter().enumerate() {
                let time = start + step * n as f64;
                placed[i] = Some(Placed { time, by_text: time, words: vec![], sure: 0.0 });
            }
        }
        from = to;
    }
    placed
}

/// The pace of the recording and the shift of every line: heard = pace * time + shift. The shift
/// changes only where something was cut out or put in.
fn course(points: &[(f64, f64)]) -> Option<(f64, Vec<f64>)> {
    let range = points.last()?.0 - points.first()?.0;
    let mut best = (0, 1.0);
    for (i, a) in points.iter().enumerate() {
        for b in &points[i + 1..] {
            let pace = (b.1 - a.1) / (b.0 - a.0);
            if b.0 - a.0 < range / 4.0 || !(0.5..2.0).contains(&pace) {
                continue;
            }
            let shift = a.1 - pace * a.0;
            let on = points.iter().filter(|p| (p.1 - pace * p.0 - shift).abs() < NEAR).count();
            if on > best.0 {
                best = (on, pace);
            }
        }
    }
    // Two lines on both sides of a cut say nothing about the pace, and it is hardly ever changed.
    let ways = [refine(points, best.1), refine(points, 1.0)];
    let on = |(pace, shifts): &(f64, Vec<f64>)| {
        points.iter().zip(shifts).filter(|(p, s)| (p.1 - pace * p.0 - **s).abs() < NEAR).count()
            as i32
            - CUT as i32 * shifts.windows(2).filter(|w| w[0] != w[1]).count() as i32
    };
    let [found, same] = ways;
    let best = if on(&same) > on(&found) { same } else { found };
    (on(&best) >= CUT as i32).then_some(best)
}

fn refine(points: &[(f64, f64)], mut pace: f64) -> (f64, Vec<f64>) {
    let mut shifts = Vec::new();
    for _ in 0..4 {
        let rests: Vec<f64> = points.iter().map(|p| p.1 - pace * p.0).collect();
        shifts = steady(&rests);
        // One pace for all parts, each with a middle of its own.
        let (mut up, mut down) = (0.0, 0.0);
        let mut from = 0;
        while from < points.len() {
            let to = (from..points.len()).find(|&i| shifts[i] != shifts[from]);
            let to = to.unwrap_or(points.len());
            let on: Vec<_> =
                (from..to).filter(|&i| (rests[i] - shifts[i]).abs() < NEAR).map(|i| points[i]).collect();
            let count = on.len().max(1) as f64;
            let x = on.iter().map(|p| p.0).sum::<f64>() / count;
            let y = on.iter().map(|p| p.1).sum::<f64>() / count;
            up += on.iter().map(|p| (p.0 - x) * (p.1 - y)).sum::<f64>();
            down += on.iter().map(|p| (p.0 - x).powi(2)).sum::<f64>();
            if !on.is_empty() {
                shifts[from..to].fill(y - pace * x);
            }
            from = to;
        }
        if down > 0.0 {
            pace = up / down;
        }
    }
    (pace, shifts)
}

/// The shift each line has, given what is left of its time: the fewest changes that put the most
/// lines in place.
fn steady(rests: &[f64]) -> Vec<f64> {
    let count = rests.len();
    let mut cost = vec![0u32; count];
    let mut from = vec![0usize; count * count];
    for (i, rest) in rests.iter().enumerate() {
        let least = (0..count).min_by_key(|&s| cost[s]).unwrap_or(0);
        let jump = cost[least] + CUT;
        for s in 0..count {
            let stay = i == 0 || cost[s] <= jump;
            from[i * count + s] = if stay { s } else { least };
            if !stay {
                cost[s] = jump;
            }
            cost[s] += u32::from((rest - rests[s]).abs() >= NEAR);
        }
    }
    let mut s = (0..count).min_by_key(|&s| cost[s]).unwrap_or(0);
    let mut shifts = vec![0.0; count];
    for i in (0..count).rev() {
        shifts[i] = rests[s];
        s = from[i * count + s];
    }
    shifts
}

#[cfg(test)]
mod tests {
    use super::super::align::tests::sung;
    use super::super::helper::SIGNS;
    use super::*;

    const TEXT: [&str; 12] = [
        "тихо падает снег",
        "белый на крыше",
        "город уснул",
        "где то горит окно",
        "поезд ушел",
        "ночь на вокзале",
        "дальние огни",
        "ветер несет листву",
        "утро придет",
        "солнце над полем",
        "теплый туман",
        "новая песня дня",
    ];

    /// Every line begins 25 rows after the one before, which is a second.
    fn song(lines: &[&str], start: usize) -> Heard {
        let mut out = ".".repeat(start);
        for line in lines {
            out += line;
            out += &".".repeat(25 - line.chars().count());
        }
        sung(&out)
    }

    fn timed(lines: &[&str], pace: f64, shift: f64) -> Vec<Line> {
        let line = |(i, text): (usize, &&str)| Line {
            text: text.to_string(),
            time: Some((i as f64 - shift) / pace),
        };
        lines.iter().enumerate().map(line).collect()
    }

    fn untimed(lines: &[&str]) -> Vec<Line> {
        lines.iter().map(|text| Line { text: text.to_string(), time: None }).collect()
    }

    fn times(place: &Place) -> Vec<Option<f64>> {
        let round = |line: &Placed| (line.time * 100.0).round() / 100.0;
        place.lines.iter().map(|line| line.as_ref().map(round)).collect()
    }

    #[test]
    fn a_text_goes_to_the_place_of_the_voice() {
        let place = find(&song(&TEXT, 50), &[timed(&TEXT, 0.8, -5.0)]).unwrap();
        assert!((place.pace - 0.8).abs() < 1e-3, "{}", place.pace);
        assert_eq!(times(&place), (2..14).map(|s| Some(s as f64)).collect::<Vec<_>>());
        let words = &place.lines[3].as_ref().unwrap().words;
        assert_eq!(words.iter().map(|w| w.text.as_str()).collect::<String>(), TEXT[3]);
        assert!((words[1].start - 0.16).abs() < 1e-9);
    }

    #[test]
    fn a_cut_leaves_out_its_lines_and_moves_the_rest() {
        let left: Vec<&str> = TEXT[..5].iter().chain(&TEXT[8..]).copied().chain(TEXT).collect();
        let whole: Vec<&str> = TEXT.iter().copied().chain(TEXT).collect();
        let place = find(&song(&left, 25), &[timed(&whole, 1.0, 0.0)]).unwrap();
        let expected: Vec<Option<f64>> = (1..6)
            .map(|s| Some(s as f64))
            .chain([None; 3])
            .chain((6..22).map(|s| Some(s as f64)))
            .collect();
        assert_eq!(times(&place), expected);
    }

    #[test]
    fn a_text_without_times_gets_them() {
        let mut lines = untimed(&TEXT);
        lines.insert(4, Line { text: "эту строку никто не поет".into(), time: None });
        let place = find(&song(&TEXT, 0), &[lines]).unwrap();
        let expected: Vec<Option<f64>> = (0..4)
            .map(|s| Some(s as f64))
            .chain([None])
            .chain((4..12).map(|s| Some(s as f64)))
            .collect();
        assert_eq!(times(&place), expected);
    }

    #[test]
    fn the_text_of_the_song_is_chosen_and_a_foreign_one_refused() {
        let foreign = [
            "корабли уходят в море",
            "чайки кричат им вслед",
            "якорь лежит на дне",
            "волны шумят всю ночь",
            "парус белеет вдали",
            "берег остался пуст",
            "старый маяк погас",
            "рыбак чинит сеть",
            "соленые брызги",
        ];
        // A piece holds 25 seconds.
        let long: Vec<&str> = TEXT.iter().cycle().take(60).copied().collect();
        let heard = song(&long, 0);
        let texts = [timed(&foreign, 1.0, 0.0), timed(&long, 1.0, 3.0)];
        assert_eq!(find(&heard, &texts).map(|place| place.text), Some(1));
        assert!(find(&heard, &texts[..1]).is_none());
        assert!(find(&song(&foreign, 0), &texts[1..]).is_none());
    }

    /// Which lines are shown when those after `from` are sung as `heard`.
    fn lines_on(from: usize, heard: &[&str]) -> Vec<bool> {
        let long: Vec<&str> = TEXT.iter().cycle().take(36).copied().collect();
        let mut other = long.clone();
        other[from..from + heard.len()].copy_from_slice(heard);
        let place = find(&song(&other, 25), &[timed(&long, 1.0, 0.0)]).unwrap();
        place.lines.iter().map(Option::is_some).collect()
    }

    #[test]
    fn a_verse_that_is_not_in_this_recording_is_left_out() {
        let foreign = [
            "корабли уходят в море",
            "чайки кричат им вслед",
            "якорь лежит на дне",
            "волны шумят всю ночь",
            "парус белеет вдали",
        ];
        let on = lines_on(12, &foreign);
        assert_eq!(on, (0..36).map(|i| !(12..17).contains(&i)).collect::<Vec<_>>());
        // Nobody sings there at all.
        assert_eq!(lines_on(12, &[""; 6]).iter().filter(|on| !**on).count(), 6);
        // One line may be sung or heard badly.
        assert!(lines_on(12, &foreign[..1]).iter().all(|on| *on));
        assert!(lines_on(12, &[""]).iter().all(|on| *on));
    }

    #[test]
    fn the_name_of_a_singer_is_not_a_line() {
        // One stands where the next line is sung, the other in silence, the third is sung.
        let mut text: Vec<&str> = TEXT.iter().cycle().take(24).copied().collect();
        text[8] = "Нина Лесная";
        text[15] = "Иван Дубов";
        text[20] = "Анна Речная";
        let mut heard = text.clone();
        heard[8] = "корабли уходят в море";
        heard[15] = "";
        heard[20] = "анна речная";
        let place = find(&song(&heard, 25), &[timed(&text, 1.0, 0.0)]).unwrap();
        let out: Vec<usize> = (0..24).filter(|&i| place.lines[i].is_none()).collect();
        assert_eq!(out, [8, 15]);
    }

    #[test]
    fn a_line_heard_badly_gets_its_words_in_its_own_place() {
        let mut heard = TEXT;
        heard[5] = "ночь ну вокжала";
        let place = find(&song(&heard, 25), &[timed(&TEXT, 1.0, 0.0)]).unwrap();
        let line = place.lines[5].as_ref().unwrap();
        assert_eq!(line.words.iter().map(|w| w.text.as_str()).collect::<String>(), TEXT[5]);
        assert!((line.time - 6.0).abs() < 0.1, "{}", line.time);
    }

    #[test]
    fn a_line_heard_badly_is_found_in_a_text_without_times() {
        // It comes after a break, and the line above is long over.
        let mut heard = song(&TEXT[..5], 0);
        heard.add(&song(&["", "", "", "ну жа вокжал"], 0));
        heard.add(&song(&TEXT[6..], 0));
        let place = find(&heard, &[untimed(&TEXT)]).unwrap();
        let line = place.lines[5].as_ref().unwrap();
        assert!((line.time - 8.0).abs() < 0.3 && !line.words.is_empty(), "{}", line.time);
        assert_eq!(line.by_text, line.time);
    }

    #[test]
    fn a_line_with_little_room_is_shown_only_if_it_is_heard() {
        // Every line follows the one before after four rows, so the sixth has less than a second.
        let shown = |sixth: &str| {
            let mut sound = TEXT;
            sound[5] = sixth;
            let place = find(&sung(&(sound.join("....") + "....")), &[untimed(&TEXT)]).unwrap();
            place.lines[5].is_some()
        };
        assert!(shown("ну жа вокжал"));
        assert!(!shown("............"));
    }

    #[test]
    fn the_text_tells_a_soft_word_from_a_sound_before_the_line() {
        // The first word of the sixth line is hardly heard, a second before the others.
        let mut words = TEXT;
        words[5] = "я иду домой";
        let mut heard = song(&TEXT[..5], 0);
        let mut soft: Vec<f32> = sung("я").rows().flatten().map(|x| x - 3.0).collect();
        soft[SIGNS - 1] = -0.1;
        heard.add(&Heard::from_rows(soft));
        heard.add(&song(&["", "иду домой"], 0));
        heard.add(&song(&TEXT[6..], 0));
        let begins = |time: f64| {
            let mut lines = timed(&words, 1.0, 0.0);
            for line in &mut lines[6..] {
                line.time = line.time.map(|time| time + 1.0);
            }
            lines[5].time = Some(time);
            find(&heard, &[lines]).unwrap().lines[5].as_ref().unwrap().time
        };
        assert!((begins(5.0) - 5.0).abs() < 0.05, "{}", begins(5.0));
        assert!((begins(6.0) - 6.0).abs() < 0.1, "{}", begins(6.0));
    }

    #[test]
    fn a_line_the_text_has_too_late_stays_where_it_is_heard() {
        let mut lines = timed(&TEXT, 1.0, 0.0);
        lines[5].time = Some(6.24);
        let place = find(&song(&TEXT, 25), &[lines]).unwrap();
        let line = place.lines[5].as_ref().unwrap();
        assert!((line.time - 6.0).abs() < 1e-9 && !line.words.is_empty(), "{}", line.time);
    }

    #[test]
    fn the_beginning_of_a_song_is_enough() {
        let whole: Vec<&str> = TEXT.iter().cycle().take(60).copied().collect();
        let place = find(&song(&TEXT, 0), &[timed(&whole, 1.0, 0.0)]).unwrap();
        assert_eq!(place.lines.iter().flatten().count(), TEXT.len());
    }

    #[test]
    fn a_chorus_that_comes_once_more_is_shown_once_more() {
        // The text has the whole song once, and the recording ends with four of its lines again.
        let sung: Vec<&str> = TEXT.iter().chain(&TEXT[3..7]).copied().collect();
        let mut heard = song(&TEXT, 0);
        heard.add(&song(&["", "", "", "", "", ""], 0));
        heard.add(&song(&sung[12..], 0));
        let place = find(&heard, &[timed(&TEXT, 1.0, 0.0)]).unwrap();
        let again: Vec<(usize, f64)> =
            place.again.iter().map(|a| (a.line, a.placed.time.round())).collect();
        assert_eq!(again, [(3, 18.0), (4, 19.0), (5, 20.0), (6, 21.0)]);
    }

    #[test]
    fn what_a_remix_repeats_goes_before_what_it_leaves_out() {
        // Six lines are not sung, and six others come once more in their place. A number does not
        // tell what is sung, so only the others do.
        let mut text: Vec<&str> = TEXT.iter().cycle().take(30).copied().collect();
        text[12..18].fill("якорь 5 лежит на дне");
        let mut heard = text.clone();
        heard[12..18].copy_from_slice(&TEXT[2..8]);
        let place = find(&song(&heard, 25), &[timed(&text, 1.0, 0.0)]).unwrap();
        assert!(place.lines[12..18].iter().all(Option::is_none));
        assert_eq!(place.lines.iter().flatten().count(), 24);
        let again: Vec<f64> = place.again.iter().map(|a| a.placed.time.round()).collect();
        assert_eq!(again, [13.0, 14.0, 15.0, 16.0, 17.0, 18.0]);
    }

    #[test]
    fn a_text_in_another_order_goes_by_its_lines() {
        // Every line lasts another time than in the text, and its halves have changed places.
        let turned: Vec<&str> = TEXT[6..].iter().chain(&TEXT[..6]).copied().collect();
        let lines: Vec<Line> = TEXT
            .iter()
            .enumerate()
            .map(|(i, text)| Line { text: text.to_string(), time: Some((i * i) as f64) })
            .collect();
        let place = find(&song(&turned, 25), &[lines]).unwrap();
        assert!(place.lines.iter().all(Option::is_none));
        let order: Vec<usize> = place.again.iter().map(|again| again.line).collect();
        assert_eq!(order, [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]);
    }

    #[test]
    fn the_first_lines_tell_where_the_rest_will_be() {
        let whole: Vec<&str> = TEXT.iter().cycle().take(60).copied().collect();
        let heard = song(&TEXT[..10], 25).part(0, 260);
        let place = early(&heard, &timed(&whole, 1.0, 0.0)).unwrap();
        assert_eq!(times(&place), (1..61).map(|s| Some(s as f64)).collect::<Vec<_>>());
        // The last line was not heard to its end.
        let with_words = place.lines.iter().flatten().filter(|line| !line.words.is_empty()).count();
        assert_eq!(with_words, 9);
        assert!(early(&song(&TEXT[..4], 25), &timed(&whole, 1.0, 0.0)).is_none());
    }

    #[test]
    fn a_line_heard_as_noise_still_gets_words_where_it_belongs() {
        let mut heard = TEXT;
        heard[5] = "но на вокзал";
        let place = find(&song(&heard, 25), &[timed(&TEXT, 1.0, 0.0)]).unwrap();
        assert!(place.lines.iter().flatten().all(|line| !line.words.is_empty()));
    }

    #[test]
    fn a_long_cut_does_not_look_like_another_pace() {
        // Forty seconds of music were put into the middle: the text lasts much longer here.
        let mut points: Vec<(f64, f64)> = (0..24).map(|i| (i as f64 * 4.0, i as f64 * 4.0)).collect();
        for point in &mut points[12..] {
            point.1 += 40.0;
        }
        let (pace, shifts) = course(&points).unwrap();
        assert_eq!((pace * 1000.0).round(), 1000.0);
        assert_eq!((shifts[0].round(), shifts[23].round()), (0.0, 40.0));
    }

    #[test]
    fn a_text_with_other_words_is_told_from_one_that_is_hard_to_hear() {
        let long: Vec<&str> = TEXT.iter().cycle().take(60).copied().collect();
        let foreign: Vec<&str> = [
            "корабли уходят в море",
            "чайки кричат им вслед",
            "якорь лежит на дне",
            "волны шумят всю ночь",
        ]
        .repeat(4);
        let heard = song(&long, 0);
        let said = answer(&heard, &[timed(&foreign, 1.0, 0.0)]);
        assert!(said.place.is_none() && said.other);
        // A hum tells nothing about the words.
        let said = answer(&sung(&".".repeat(1500)), &[timed(&TEXT, 1.0, 0.0)]);
        assert!(said.place.is_none() && !said.other && said.silent);
        assert!(!answer(&heard, &[]).silent);
        assert!(!answer(&heard, &[timed(&long, 1.0, 3.0)]).other);
    }
}
