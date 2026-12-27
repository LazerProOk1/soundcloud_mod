//! Runs the model in a process of its own. It needs a few hundred megabytes while it listens, and
//! only the end of a process gives all of them back.

use std::ffi::OsStr;
use std::io::Write;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use ort::session::Session;
use ort::value::Tensor;

use super::install::{LIBRARY, MODEL};
use super::sound::{self, BANDS, RATE};

/// The first word of the command line that makes the program a helper instead of a player.
const FLAG: &str = "--hear-voice";
/// The signs the model knows, in its order; the last one, which has no letter, is "nothing here".
pub const LETTERS: &str = "\u{2581}'abcdefghijklmnopqrstuvwxyzабвгдежзийклмнопрстуфхцчшщъыьэюя";
pub const SIGNS: usize = 61;
/// Samples behind one row of the answer.
const STEP: usize = 640;
/// Seconds behind one row of the answer.
pub const ROW_SECS: f64 = STEP as f64 / RATE as f64;
/// A piece that is heard at once, and what is heard around it so that no word is cut.
const CORE: usize = 20 * RATE;
const AROUND: usize = CORE / 8;
/// The shortest sound that has a row in the answer.
const LEAST: usize = 800;
const TIMEOUT: Duration = Duration::from_secs(300);

/// The model writes an English word among Russian ones in Russian letters, or in both at once
/// ("runнin", "hurт"): letters of the two that sound alike.
const ALIKE: [(char, &str); 25] = [
    ('a', "аэ"),
    ('b', "б"),
    ('c', "ксц"),
    ('d', "д"),
    ('e', "еэи"),
    ('f', "ф"),
    ('g', "гж"),
    ('h', "х"),
    ('i', "ийа"),
    ('j', "жд"),
    ('k', "к"),
    ('l', "л"),
    ('m', "м"),
    ('n', "н"),
    ('o', "оа"),
    ('p', "п"),
    ('q', "к"),
    ('r', "р"),
    ('s', "сз"),
    ('t', "т"),
    ('u', "уаю"),
    ('v', "в"),
    ('w', "ву"),
    ('y', "йиу"),
    ('z', "з"),
];
/// What it costs to read a letter as one of the other alphabet.
const ACCENT: f32 = 0.3;

/// How likely every sign is in every row, as logarithms.
pub struct Heard(Vec<f32>);

impl Heard {
    fn new(mut rows: Vec<f32>) -> Self {
        let place = |c: char| LETTERS.chars().position(|l| l == c);
        let alike: Vec<(usize, usize)> = ALIKE
            .iter()
            .flat_map(|(a, others)| others.chars().filter_map(|b| Some((place(*a)?, place(b)?))))
            .collect();
        for row in rows.as_chunks_mut::<SIGNS>().0 {
            let own = *row;
            for &(a, b) in &alike {
                row[a] = row[a].max(own[b] - ACCENT);
                row[b] = row[b].max(own[a] - ACCENT);
            }
        }
        Heard(rows)
    }

    pub fn rows(&self) -> std::slice::Iter<'_, [f32; SIGNS]> {
        self.0.as_chunks().0.iter()
    }

    pub fn len(&self) -> usize {
        self.0.len() / SIGNS
    }

    /// The rows from `from` on, `count` of them or as many as there are.
    pub fn part(&self, from: usize, count: usize) -> Heard {
        let to = (from + count).min(self.len());
        Heard(self.0[from * SIGNS..to * SIGNS].to_vec())
    }

    #[cfg(test)]
    pub fn from_rows(rows: Vec<f32>) -> Self {
        Heard::new(rows)
    }
}

/// Does the work of the helper if the program was started as one.
pub fn run_if_asked() -> bool {
    let mut args = std::env::args_os().skip(1);
    if args.next().is_none_or(|flag| flag != FLAG) {
        return false;
    }
    step_back();
    let dir = args.next().unwrap_or_default();
    let answer = listen(Path::new(&dir), args.next().as_deref().map(Path::new));
    let sent = answer.and_then(|rows| {
        let bytes: Vec<u8> = rows.iter().flat_map(|x| x.to_le_bytes()).collect();
        let mut out = std::io::stdout().lock();
        out.write_all(&(bytes.len() as u32).to_le_bytes())
            .and_then(|()| out.write_all(&bytes))
            .and_then(|()| out.flush())
            .map_err(|e| e.to_string())
    });
    if let Err(error) = sent {
        eprintln!("{error}");
        std::process::exit(1);
    }
    true
}

/// Lets everything else on the computer go first: the player must not stutter.
fn step_back() {
    #[cfg(unix)]
    unsafe {
        libc::nice(10);
    }
}

/// Without a song it only makes sure that the model starts, and hears a second of silence.
fn listen(dir: &Path, song: Option<&Path>) -> Result<Vec<f32>, String> {
    let sound = song.map_or(Ok(vec![0.0; RATE]), sound::read)?;
    let env = ort::init_from(dir.join(LIBRARY))
        .map_err(|e| format!("library: {e}"))?
        .build()
        .map_err(|e| format!("library: {e}"))?;
    let mut model = load(&env, &dir.join(MODEL)).map_err(|e| format!("model: {e}"))?;
    let mut rows = Vec::with_capacity(sound.len() / STEP * SIGNS);
    for from in (0..sound.len()).step_by(CORE) {
        let start = from.saturating_sub(AROUND);
        let piece = &sound[start..sound.len().min(from + CORE + AROUND)];
        if piece.len() < LEAST {
            break;
        }
        let (bands, wide) = sound::bands(piece);
        let answer = ask(&mut model, bands, wide).map_err(|e| format!("model: {e}"))?;
        let first = (from - start) / STEP * SIGNS;
        let last = answer.len().min(first + CORE / STEP * SIGNS);
        rows.extend_from_slice(answer.get(first..last).unwrap_or_default());
    }
    Ok(rows)
}

fn load(env: &ort::environment::Environment, model: &Path) -> ort::Result<Session> {
    // Half of the cores stay for the player and everything else.
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get() / 2);
    Session::builder(env)?
        .with_intra_threads(cores.clamp(1, 4))?
        // Each of these gives up a little speed for a lot of memory.
        .with_memory_pattern(false)?
        .with_config_entry("session.disable_prepacking", "1")?
        .with_execution_providers([ort::ep::CPU::default().with_arena_allocator(false).build()])?
        .commit_from_file(model)
}

fn ask(model: &mut Session, bands: Vec<f32>, wide: usize) -> ort::Result<Vec<f32>> {
    let answer = model.run(ort::inputs![
        "features" => Tensor::from_array(([1, BANDS, wide], bands))?,
        "feature_lengths" => Tensor::from_array(([1], vec![wide as i64]))?,
    ])?;
    Ok(answer["raw_log_probs"].try_extract_tensor::<f32>()?.1.to_vec())
}

/// Tells why the model does not start on this computer, if it does not.
pub async fn try_out(dir: &Path) -> Result<(), String> {
    ask_helper(&[dir.as_ref()]).await.map(drop)
}

/// Starts a helper for a song and waits for what it heard. Dropping the future stops it.
pub async fn hear(dir: &Path, song: &Path) -> Result<Heard, String> {
    ask_helper(&[dir.as_ref(), song.as_ref()]).await
}

async fn ask_helper(args: &[&OsStr]) -> Result<Heard, String> {
    let program = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut command = tokio::process::Command::new(program);
    command.arg(FLAG).args(args).stdin(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    {
        const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x4000;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(BELOW_NORMAL_PRIORITY_CLASS | CREATE_NO_WINDOW);
    }
    let output = tokio::time::timeout(TIMEOUT, command.output())
        .await
        .map_err(|_| "timed out".to_string())?
        .map_err(|e| format!("start: {e}"))?;
    // The library may stumble while the process ends: what counts is that the answer is whole.
    read_answer(&output.stdout).ok_or_else(|| {
        let said = String::from_utf8_lossy(&output.stderr);
        let last = said.lines().rev().find(|line| !line.trim().is_empty());
        format!("{}: {}", output.status, last.unwrap_or("nothing said"))
    })
}

fn read_answer(bytes: &[u8]) -> Option<Heard> {
    let (size, rows) = bytes.split_first_chunk()?;
    if rows.len() != u32::from_le_bytes(*size) as usize || rows.is_empty() {
        return None;
    }
    Some(Heard::new(rows.as_chunks().0.iter().map(|&number| f32::from_le_bytes(number)).collect()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_sign_but_the_last_is_a_letter() {
        assert_eq!(LETTERS.chars().count(), SIGNS - 1);
    }

    #[test]
    fn half_an_answer_is_none() {
        let mut bytes = (SIGNS as u32 * 4).to_le_bytes().to_vec();
        bytes.extend((0..SIGNS).flat_map(|i| (i as f32).to_le_bytes()));
        assert_eq!(read_answer(&bytes).map(|heard| heard.len()), Some(1));
        assert!(read_answer(&bytes[..bytes.len() - 1]).is_none());
        assert!(read_answer(&[]).is_none());
    }
}
