use std::num::NonZeroU16;

/// The output thread owns the choice. A temporary fallback (e.g. unplugged USB)
/// does not erase it; the next reconnect tries the user's device again.
#[derive(Default)]
pub(crate) struct OutputSelection {
    device: Option<String>,
}

impl OutputSelection {
    pub(crate) fn switch_to<T, E>(
        &mut self,
        choice: Option<String>,
        open: impl FnOnce(Option<&str>) -> Result<T, E>,
    ) -> Result<T, E> {
        let sink = open(choice.as_deref())?;
        self.device = choice;
        Ok(sink)
    }

    pub(crate) fn reconnect<T, E>(
        &self,
        open: impl FnMut(Option<&str>) -> Result<T, E>,
    ) -> Result<T, E> {
        preferred_then_default(self.device.as_deref(), open)
    }
}

/// A Windows surround endpoint may accept a stereo stream without remixing music
/// into extra channels. Never require stereo from a driver that only accepts its
/// native layout, and leave mono, stereo and other platforms unchanged.
pub(crate) fn open_channel_layout<T, E>(
    windows: bool,
    channels: Option<u16>,
    open: impl FnMut(Option<NonZeroU16>) -> Result<T, E>,
) -> Result<T, E> {
    let stereo = if windows && channels.is_some_and(|count| count > 2) {
        NonZeroU16::new(2)
    } else {
        None
    };
    preferred_then_default(stereo, open)
}

fn preferred_then_default<P, T, E>(
    preferred: Option<P>,
    mut open: impl FnMut(Option<P>) -> Result<T, E>,
) -> Result<T, E> {
    if let Some(value) = preferred {
        if let Ok(result) = open(Some(value)) {
            return Ok(result);
        }
    }
    open(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconnect_prefers_the_last_successfully_opened_device() {
        let mut output = OutputSelection::default();
        output
            .switch_to(Some("headphones".into()), |_| Ok::<_, ()>(()))
            .unwrap();
        assert!(output
            .switch_to(Some("missing".into()), |_| Err::<(), _>("offline"))
            .is_err());
        assert_eq!(
            output
                .reconnect(|id| Ok::<_, ()>(id.map(str::to_owned)))
                .unwrap()
                .as_deref(),
            Some("headphones")
        );
    }

    #[test]
    fn reconnect_falls_back_when_the_picked_device_is_offline() {
        let mut output = OutputSelection::default();
        output
            .switch_to(Some("usb".into()), |_| Ok::<_, ()>(()))
            .unwrap();
        let mut attempts = Vec::new();
        let result = output.reconnect(|id| {
            attempts.push(id.map(str::to_owned));
            if id.is_none() {
                Ok("default")
            } else {
                Err("unplugged")
            }
        });
        assert_eq!(result, Ok("default"));
        assert_eq!(attempts, [Some("usb".into()), None]);
    }

    #[test]
    fn selecting_system_default_forgets_the_old_device() {
        let mut output = OutputSelection::default();
        output
            .switch_to(Some("usb".into()), |_| Ok::<_, ()>(()))
            .unwrap();
        output.switch_to(None, |_| Ok::<_, ()>(())).unwrap();
        let mut attempts = Vec::new();
        assert_eq!(
            output.reconnect(|id| {
                attempts.push(id.map(str::to_owned));
                Err::<(), _>("no output")
            }),
            Err("no output")
        );
        assert_eq!(attempts, [None]);
    }

    #[test]
    fn surround_devices_try_stereo_only_on_windows() {
        for (windows, channels, first) in [
            (true, Some(8), Some(2)),
            (true, Some(2), None),
            (true, Some(1), None),
            (true, None, None),
            (false, Some(6), None),
        ] {
            let mut attempts = Vec::new();
            open_channel_layout(windows, channels, |override_channels| {
                attempts.push(override_channels.map(std::num::NonZeroU16::get));
                Ok::<_, ()>(())
            })
            .unwrap();
            assert_eq!(attempts, [first]);
        }
    }

    #[test]
    fn unsupported_stereo_falls_back_to_the_devices_native_layout() {
        let mut attempts = Vec::new();
        let opened = open_channel_layout(true, Some(6), |over| {
            attempts.push(over.map(std::num::NonZeroU16::get));
            if over.is_none() {
                Ok("native layout")
            } else {
                Err("unsupported")
            }
        });
        assert_eq!(opened, Ok("native layout"));
        assert_eq!(attempts, [Some(2), None]);
    }
}
