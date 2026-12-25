//! Turns what was heard into times for the lines of a text, and tells whether to believe them.

use serde::{Deserialize, Serialize};

use super::align::{spell, telling, Word};
use super::helper::{Heard, ROW_SECS};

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
/// Letters a text needs to be compared with others.
const SHORT: usize = 60;
/// The model hears where a letter begins; the last one of a word still sounds for about so long.
const RINGS: f64 = 0.25;
/// Seconds a line nobody heard stands before the first or after the last one.
const PAUSE: f64 = 3.0;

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
}

#[derive(Serialize, Debug)]
pub struct Place {
    /// Which of the texts it is.
    pub text: usize,
    /// How much slower the recording is than the one the text was timed to.
    pub pace: f64,
    /// For every line of the text; none for one that is not in this recording.
    pub lines: Vec<Option<Placed>>,
}

/// The text of the song among several, or the only one, if the voice confirms it.
pub fn find(heard: &Heard, texts: &[Vec<Line>]) -> Option<Place> {
    let place = |text: usize| {
        let (pace, lines) = place(heard, &texts[text])?;
        Some(Place { text, pace, lines })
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

fn place(heard: &Heard, lines: &[Line]) -> Option<(f64, Vec<Option<Placed>>)> {
    let text = spell(lines.iter().map(|l| l.text.as_str()));
    if text.words() < FEW {
        return None;
    }
    let mut found = text.align(heard);
    found.resize(lines.len(), Vec::new());
    let secs = heard.len() as f64 * ROW_SECS;
    if lines.iter().all(|l| l.time.is_some()) {
        by_times(lines, &found, secs)
    } else {
        let sure = found.iter().flatten().filter(|w| w.sure > 0.5).count();
        (sure * 2 >= text.words()).then(|| (1.0, by_neighbours(lines, &found, secs)))
    }
}

fn heard_line(line: &Line, words: &[Word]) -> Placed {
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
    Placed { time, by_text: time, words: sung.collect() }
}

/// The times of the text say how far apart its lines are, so the voice only has to say where they
/// all are, and slips of the voice show.
fn by_times(lines: &[Line], found: &[Vec<Word>], secs: f64) -> Option<(f64, Vec<Option<Placed>>)> {
    let times: Vec<f64> = lines.iter().filter_map(|l| l.time).collect();
    let heard: Vec<usize> = (0..lines.len()).filter(|&i| !found[i].is_empty()).collect();
    let points: Vec<(f64, f64)> = heard.iter().map(|&i| (times[i], found[i][0].start)).collect();
    let (pace, shifts) = course(&points)?;
    let off = |k: usize| (points[k].1 - pace * points[k].0 - shifts[k]).abs();
    let on = (0..points.len()).filter(|&k| off(k) < 0.5).count();
    let written = lines.iter().filter(|l| l.text.chars().any(char::is_alphabetic)).count();
    if on < FEW || on * 10 < heard.len() * 6 || heard.len() * 10 < written * 3 {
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
            let line = heard_line(&lines[i], &found[i]);
            before = line.time;
            placed[i] = Some(Placed { by_text: pace * times[i] + shift, ..line });
            continue;
        }
        let gap = |k: &usize| (times[known[*k].0] - times[i]).abs();
        let near = [after.checked_sub(1), Some(after).filter(|&k| k < known.len())];
        let near = near.into_iter().flatten().min_by(|a, b| gap(a).total_cmp(&gap(b)))?;
        let (line, shift) = known[near];
        let time = found[line][0].start + (times[i] - times[line]) * pace;
        // What was cut out of the recording has no room between the lines that are left.
        let next = known.get(after).map_or(secs, |&(k, _)| found[k][0].start);
        if time > before && time < next && time > -NEAR {
            before = time;
            let by_text = (pace * times[i] + shift).max(0.0);
            placed[i] = Some(Placed { time: time.max(0.0), by_text, words: vec![] });
        }
    }
    Some((pace, placed))
}

/// A text without times: a line that was not heard stands between those that were.
fn by_neighbours(lines: &[Line], found: &[Vec<Word>], secs: f64) -> Vec<Option<Placed>> {
    let mut placed: Vec<Option<Placed>> = lines
        .iter()
        .zip(found)
        .map(|(line, words)| (!words.is_empty()).then(|| heard_line(line, words)))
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
        // Less than a second for a line: it is not sung here.
        if step >= 1.0 {
            for (n, &i) in missing.iter().enumerate() {
                let time = start + step * n as f64;
                placed[i] = Some(Placed { time, by_text: time, words: vec![] });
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
    if best.0 < CUT as usize {
        return None;
    }
    let mut pace = best.1;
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
    Some((pace, shifts))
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
        let mut lines: Vec<Line> =
            TEXT.iter().map(|text| Line { text: text.to_string(), time: None }).collect();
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
}
