// The pet only knows OS window and monitor geometry. It never samples screen
// pixels, app contents, pointer position, or keyboard input.
use std::{
    sync::mpsc::{self, RecvTimeoutError, Sender},
    thread,
    time::{Duration, Instant},
};

use tauri::{
    webview::NewWindowResponse, AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

const LABEL: &str = "roaming-decko";
pub enum Command {
    Start,
    Pause,
    Stop,
}

struct Queue(Sender<Command>);

#[derive(Clone, Copy)]
struct Bounds {
    min_x: f64,
    min_y: f64,
    max_x: f64,
    max_y: f64,
    scale: f64,
}

impl Bounds {
    fn new(origin: (i32, i32), area: (u32, u32), pet: (u32, u32), scale: f64) -> Option<Self> {
        if pet.0 > area.0 || pet.1 > area.1 {
            return None;
        }
        let width = f64::from(area.0 - pet.0);
        let height = f64::from(area.1 - pet.1);
        let padding_x = (10.0 * scale).min(width / 2.0);
        let padding_y = (10.0 * scale).min(height / 2.0);
        let x = f64::from(origin.0);
        let y = f64::from(origin.1);
        Some(Self {
            min_x: x + padding_x,
            min_y: y + padding_y,
            max_x: x + width - padding_x,
            max_y: y + height - padding_y,
            scale,
        })
    }

    fn for_window(window: &WebviewWindow) -> Option<Self> {
        let monitor = window
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| window.primary_monitor().ok().flatten())?;
        let area = monitor.work_area();
        let pet = window.outer_size().ok()?;
        Self::new(
            (area.position.x, area.position.y),
            (area.size.width, area.size.height),
            (pet.width, pet.height),
            monitor.scale_factor(),
        )
    }
}

struct Wander {
    x: f64,
    y: f64,
    dx: f64,
    dy: f64,
}

impl Wander {
    fn start(bounds: Bounds) -> Self {
        Self {
            x: (bounds.max_x - 25.0 * bounds.scale).max(bounds.min_x),
            y: (bounds.max_y - 8.0 * bounds.scale).max(bounds.min_y),
            dx: -34.0,
            dy: -10.0,
        }
    }

    fn step(&mut self, bounds: Bounds, seconds: f64) {
        // Clamp after monitor arrangement/DPI changes; never catch up after sleep.
        self.x = self.x.clamp(bounds.min_x, bounds.max_x);
        self.y = self.y.clamp(bounds.min_y, bounds.max_y);
        let dx = self.dx * bounds.scale * seconds.min(0.06);
        let dy = self.dy * bounds.scale * seconds.min(0.06);
        self.x += dx;
        self.y += dy;
        if self.x <= bounds.min_x || self.x >= bounds.max_x {
            self.dx = if self.x <= bounds.min_x { 34.0 } else { -34.0 };
            self.x = self.x.clamp(bounds.min_x, bounds.max_x);
        }
        if self.y <= bounds.min_y || self.y >= bounds.max_y {
            self.dy = if self.y <= bounds.min_y { 10.0 } else { -10.0 };
            self.y = self.y.clamp(bounds.min_y, bounds.max_y);
        }
    }

    fn position(&self) -> PhysicalPosition<i32> {
        PhysicalPosition::new(self.x.round() as i32, self.y.round() as i32)
    }
}

struct Pet {
    window: WebviewWindow,
    bounds: Bounds,
    wander: Wander,
    last_tick: Instant,
    checked_monitor: Instant,
    paused: bool,
}

impl Pet {
    fn open(app: &AppHandle) -> tauri::Result<Option<Self>> {
        let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("roam.html".into()))
            .title("산책하는 덱코")
            .inner_size(132.0, 104.0)
            .visible(false)
            .focused(false)
            .focusable(false)
            .decorations(false)
            .resizable(false)
            .shadow(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .on_navigation(|url| super::window_origin(url) && url.path() == "/roam.html")
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .build()?;
        let prepare = || {
            // Fail closed: never display an overlay if the OS has not made it click-through.
            window.set_ignore_cursor_events(true)?;
            let Some(bounds) = Bounds::for_window(&window) else {
                return Ok(None);
            };
            let wander = Wander::start(bounds);
            window.set_position(wander.position())?;
            window.show()?;
            Ok(Some((bounds, wander)))
        };
        match prepare() {
            Ok(Some((bounds, wander))) => Ok(Some(Self {
                window,
                bounds,
                wander,
                last_tick: Instant::now(),
                checked_monitor: Instant::now(),
                paused: false,
            })),
            outcome => {
                let _ = window.destroy();
                outcome.map(|_| None)
            }
        }
    }

    fn set_paused(&mut self, paused: bool) {
        self.paused = paused;
        self.last_tick = Instant::now();
        let script = if paused {
            "document.documentElement.dataset.paused='yes'"
        } else {
            "delete document.documentElement.dataset.paused"
        };
        let _ = self.window.eval(script);
    }

    fn tick(&mut self) -> tauri::Result<bool> {
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_tick).as_secs_f64();
        self.last_tick = now;
        if now.duration_since(self.checked_monitor) > Duration::from_millis(500) {
            let Some(updated) = Bounds::for_window(&self.window) else {
                return Ok(false);
            };
            self.bounds = updated;
            self.checked_monitor = now;
        }
        let previous_direction = self.wander.dx.is_sign_negative();
        let previous = self.wander.position();
        self.wander
            .step(self.bounds, if self.paused { 0.0 } else { elapsed });
        if self.wander.dx.is_sign_negative() != previous_direction {
            let script = if self.wander.dx.is_sign_negative() {
                "delete document.documentElement.dataset.facing"
            } else {
                "document.documentElement.dataset.facing='right'"
            };
            let _ = self.window.eval(script);
        }
        let next = self.wander.position();
        if next != previous {
            self.window.set_position(next)?;
        }
        Ok(true)
    }
}

fn close(pet: &mut Option<Pet>) {
    if let Some(pet) = pet.take() {
        let _ = pet.window.destroy();
    }
}

pub fn install(app: AppHandle) {
    let (sender, receiver) = mpsc::channel();
    app.manage(Queue(sender));
    // Serialize start, pause, and shutdown on one worker; a worker that
    // stopped cannot move a newly opened instance with the same name.
    thread::spawn(move || {
        let mut pet: Option<Pet> = None;
        loop {
            let command = if let Some(pet) = pet.as_ref() {
                let every = Duration::from_millis(if pet.paused { 200 } else { 33 });
                receiver.recv_timeout(every)
            } else {
                receiver.recv().map_err(|_| RecvTimeoutError::Disconnected)
            };
            match command {
                Ok(Command::Start) => {
                    if let Some(pet) = pet.as_mut() {
                        pet.set_paused(false);
                    } else {
                        match Pet::open(&app) {
                            Ok(opened) => pet = opened,
                            Err(message) => {
                                eprintln!("Could not open the click-through pet: {message}")
                            }
                        }
                    }
                }
                Ok(Command::Pause) => {
                    if let Some(pet) = pet.as_mut() {
                        pet.set_paused(true);
                    }
                }
                Ok(Command::Stop) => close(&mut pet),
                Err(RecvTimeoutError::Disconnected) => {
                    close(&mut pet);
                    break;
                }
                Err(RecvTimeoutError::Timeout) => {
                    if let Some(active) = pet.as_mut() {
                        if !matches!(active.tick(), Ok(true)) {
                            close(&mut pet);
                        }
                    }
                }
            }
        }
    });
}

pub fn command(app: &AppHandle, command: Command) {
    if let Some(queue) = app.try_state::<Queue>() {
        let _ = queue.0.send(command);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_inside_a_nonprimary_monitor_work_area_at_hi_dpi() {
        let bounds = Bounds::new((-2160, 25), (1900, 1000), (240, 180), 2.0).unwrap();
        let mut pet = Wander::start(bounds);
        let starting = pet.position();
        for _ in 0..8000 {
            pet.step(bounds, 0.033);
            let p = pet.position();
            assert!(p.x >= -2160 && p.x + 240 <= -260);
            assert!(p.y >= 25 && p.y + 180 <= 1025);
        }
        assert_ne!(pet.position(), starting);
    }

    #[test]
    fn cannot_start_when_the_work_area_is_smaller_than_the_pet() {
        assert!(Bounds::new((0, 0), (70, 110), (100, 80), 1.0).is_none());
    }

    #[test]
    fn clamps_after_monitor_rearrangement_without_catching_up_elapsed_time() {
        let first = Bounds::new((-900, 0), (900, 600), (120, 90), 1.0).unwrap();
        let second = Bounds::new((0, 30), (1000, 760), (120, 90), 1.0).unwrap();
        let mut pet = Wander::start(first);
        pet.step(second, 300.0);
        let p = pet.position();
        assert!(p.x >= 10 && p.x <= 13);
        assert!(p.y >= 40 && p.y + 90 <= 790);
    }
}
