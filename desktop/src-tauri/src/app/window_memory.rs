//! The window opens where it was left, at the size it was left. Done here and not in the page: the
//! window is placed before it is shown, so it never jumps.

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{
    LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Position, Size,
    WebviewWindow, Window,
};

const FILE: &str = "window.json";
/// This much of the window has to be on a screen, or it could not be dragged back.
const REACHABLE: f64 = 120.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
struct Rect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
struct Place {
    rect: Rect,
    maximized: bool,
}

/// What the next start gets; None until the window has moved.
#[derive(Default)]
pub struct WindowMemory(Mutex<Option<Place>>);

/// macOS counts the desktop in points, the other systems in pixels.
fn unit(scale: f64) -> f64 {
    if cfg!(target_os = "macos") {
        scale
    } else {
        1.0
    }
}

/// The saved place on the screens of today: whole on the screen it was on. None when that screen
/// is gone, and the size is kept alone.
fn fit(saved: Rect, screens: &[Rect]) -> Option<Rect> {
    let shared = |s: &Rect| {
        let w = (saved.x + saved.width).min(s.x + s.width) - saved.x.max(s.x);
        let h = (saved.y + saved.height).min(s.y + s.height) - saved.y.max(s.y);
        (w.max(0.0), h.max(0.0))
    };
    let screen = screens
        .iter()
        .filter(|s| shared(s).0 >= REACHABLE && shared(s).1 >= REACHABLE)
        .max_by(|a, b| {
            let area = |s: &Rect| shared(s).0 * shared(s).1;
            area(a).total_cmp(&area(b))
        })?;
    let width = saved.width.min(screen.width);
    let height = saved.height.min(screen.height);
    Some(Rect {
        x: saved.x.clamp(screen.x, screen.x + screen.width - width),
        y: saved.y.clamp(screen.y, screen.y + screen.height - height),
        width,
        height,
    })
}

fn file(app: &tauri::AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join(FILE))
}

/// Call before the window is shown.
pub fn restore(window: &WebviewWindow) {
    let Some(place) = file(window.app_handle())
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice::<Place>(&bytes).ok())
    else {
        return;
    };
    let screens: Vec<Rect> = window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|monitor| {
            let unit = unit(monitor.scale_factor());
            let area = monitor.work_area();
            Rect {
                x: f64::from(area.position.x) / unit,
                y: f64::from(area.position.y) / unit,
                width: f64::from(area.size.width) / unit,
                height: f64::from(area.size.height) / unit,
            }
        })
        .collect();
    let mac = cfg!(target_os = "macos");
    let size = |r: Rect| -> Size {
        if mac {
            LogicalSize::new(r.width, r.height).into()
        } else {
            PhysicalSize::new(r.width as u32, r.height as u32).into()
        }
    };
    let position = |r: Rect| -> Position {
        if mac {
            LogicalPosition::new(r.x, r.y).into()
        } else {
            PhysicalPosition::new(r.x as i32, r.y as i32).into()
        }
    };
    if let Some(rect) = fit(place.rect, &screens) {
        // Placed first: a screen of another scale would change the size.
        let _ = window.set_position(position(rect));
        let _ = window.set_size(size(rect));
    } else if let Some(first) = screens.first() {
        let _ = window.set_size(size(Rect {
            width: place.rect.width.min(first.width),
            height: place.rect.height.min(first.height),
            ..place.rect
        }));
        let _ = window.center();
    }
    if place.maximized {
        let _ = window.maximize();
    }
}

/// Takes note of the place of the big window; `save` writes it down.
pub fn notice(window: &Window) {
    // The mini player is the only state in which the window cannot be resized, and it keeps its
    // own place.
    if !window.is_resizable().unwrap_or(false)
        || window.is_minimized().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(true)
        || !window.is_visible().unwrap_or(false)
    {
        return;
    }
    let memory = window.state::<WindowMemory>();
    let mut last = memory.0.lock().unwrap();
    if window.is_maximized().unwrap_or(false) {
        // The size to come back to from the full screen stays.
        if let Some(place) = last.as_mut() {
            place.maximized = true;
        }
        return;
    }
    let (Ok(scale), Ok(at), Ok(size)) = (
        window.scale_factor(),
        window.outer_position(),
        window.inner_size(),
    ) else {
        return;
    };
    let unit = unit(scale);
    *last = Some(Place {
        rect: Rect {
            x: f64::from(at.x) / unit,
            y: f64::from(at.y) / unit,
            width: f64::from(size.width) / unit,
            height: f64::from(size.height) / unit,
        },
        maximized: false,
    });
}

pub fn save(app: &tauri::AppHandle) {
    let Some(place) = *app.state::<WindowMemory>().0.lock().unwrap() else {
        return;
    };
    let (Some(path), Ok(bytes)) = (file(app), serde_json::to_vec(&place)) else {
        return;
    };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let draft = path.with_extension("json.tmp");
    if std::fs::write(&draft, bytes).is_ok() {
        let _ = std::fs::rename(&draft, &path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }
    const MAIN: Rect = rect(0.0, 25.0, 1440.0, 875.0);
    const LEFT: Rect = rect(-1920.0, 0.0, 1920.0, 1080.0);

    #[test]
    fn a_window_comes_back_to_its_place() {
        let at = rect(100.0, 60.0, 1200.0, 800.0);
        assert_eq!(fit(at, &[MAIN]), Some(at));
        let second = rect(-1800.0, 40.0, 1300.0, 900.0);
        assert_eq!(fit(second, &[MAIN, LEFT]), Some(second));
    }

    #[test]
    fn a_window_of_an_unplugged_screen_has_no_place() {
        assert_eq!(fit(rect(-1800.0, 40.0, 1300.0, 900.0), &[MAIN]), None);
        assert_eq!(fit(rect(1400.0, 100.0, 1200.0, 800.0), &[MAIN]), None);
        assert_eq!(fit(rect(0.0, 0.0, 1200.0, 800.0), &[]), None);
    }

    #[test]
    fn a_window_is_whole_on_its_screen() {
        assert_eq!(
            fit(rect(700.0, 300.0, 1200.0, 800.0), &[MAIN]),
            Some(rect(240.0, 100.0, 1200.0, 800.0))
        );
        assert_eq!(
            fit(rect(0.0, 0.0, 3000.0, 2000.0), &[MAIN]),
            Some(MAIN)
        );
    }
}
