//! Files that are written whole or not at all. The bytes go into a draft beside the file, which then
//! takes its place: whoever reads the file, also after a crash, finds the old one or the new one.

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static DRAFTS: AtomicU64 = AtomicU64::new(0);

/// Every write has a draft of its own, or two at the same time would mix in one. The end of the name
/// tells the caches that it may be thrown away.
fn draft_of(path: &Path) -> PathBuf {
    let number = DRAFTS.fetch_add(1, Ordering::Relaxed);
    let mut name = OsString::from(path);
    name.push(format!(".{}-{number}.tmp", std::process::id()));
    PathBuf::from(name)
}

/// Puts `data` at `path`, and makes the folder for it. After an error the old file is still there.
pub async fn write(path: &Path, data: &[u8]) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    let draft = draft_of(path);
    let written = match tokio::fs::write(&draft, data).await {
        Ok(()) => tokio::fs::rename(&draft, path).await,
        Err(e) => Err(e),
    };
    if written.is_err() {
        tokio::fs::remove_file(&draft).await.ok();
    }
    written
}

/// The same outside of async code.
pub fn write_now(path: &Path, data: &[u8]) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let draft = draft_of(path);
    let written = std::fs::write(&draft, data).and_then(|()| std::fs::rename(&draft, path));
    if written.is_err() {
        std::fs::remove_file(&draft).ok();
    }
    written
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder of its own for every test, removed at the end.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let path = std::env::temp_dir().join(format!("atomic-{name}-{}", std::process::id()));
            std::fs::remove_dir_all(&path).ok();
            Self(path)
        }

        fn names(&self) -> Vec<String> {
            let mut names: Vec<_> = std::fs::read_dir(&self.0)
                .unwrap()
                .map(|it| it.unwrap().file_name().into_string().unwrap())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.0).ok();
        }
    }

    #[tokio::test]
    async fn a_file_is_made_with_its_folder_and_then_replaced() {
        let folder = Folder::new("replace");
        let path = folder.0.join("deep").join("place.json");
        write(&path, b"the first, a longer one").await.unwrap();
        write(&path, b"second").await.unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"second");
        write_now(&path, b"").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"");
        assert_eq!(
            std::fs::read_dir(path.parent().unwrap()).unwrap().count(),
            1
        );
    }

    #[tokio::test]
    async fn what_cannot_be_replaced_stays_and_no_draft_is_left() {
        let folder = Folder::new("refused");
        // A folder with something in it stands where the file should be.
        let taken = folder.0.join("taken");
        std::fs::create_dir_all(&taken).unwrap();
        std::fs::write(taken.join("inside"), b"kept").unwrap();
        assert!(write(&taken, b"new").await.is_err());
        assert!(write_now(&taken, b"new").is_err());
        assert_eq!(std::fs::read(taken.join("inside")).unwrap(), b"kept");
        assert_eq!(folder.names(), ["taken"]);
    }

    #[test]
    fn drafts_never_meet_and_look_like_drafts() {
        let path = Path::new("covers").join("Песня.v2.json");
        let (one, two) = (draft_of(&path), draft_of(&path));
        assert_ne!(one, two);
        for draft in [one, two] {
            assert_eq!(draft.parent(), path.parent());
            let name = draft.file_name().unwrap().to_str().unwrap().to_owned();
            assert!(name.starts_with("Песня.v2.json.") && name.ends_with(".tmp"));
        }
    }

    #[test]
    fn many_writes_at_once_leave_one_whole_file() {
        let folder = Folder::new("race");
        let path = folder.0.join("meta");
        write_now(&path, &[0; 50_000]).unwrap();
        std::thread::scope(|threads| {
            for writer in 1..=8_u8 {
                let path = &path;
                threads.spawn(move || {
                    for _ in 0..20 {
                        // Windows may refuse to replace a file that another thread replaces now.
                        write_now(path, &[writer; 50_000]).ok();
                    }
                });
            }
        });
        let data = std::fs::read(&path).unwrap();
        assert_eq!(data.len(), 50_000);
        assert!(data.iter().all(|byte| *byte == data[0]));
        assert_eq!(folder.names(), ["meta"]);
    }
}
