// The production key is embedded only by the gated release build. Development
// bundles and public CI artifacts don't register the plugin or contact GitHub.
use reqwest::{redirect::Policy, ClientBuilder};
use std::{sync::Mutex, time::Duration};
use tauri::{App, AppHandle, Manager, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

const FEED: &str = "https://github.com/deckoparty/deckoland/releases/latest/download/latest.json";
const CHECK_DELAY: Duration = Duration::from_secs(8);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const MAX_BYTES: usize = 128 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Default)]
struct Pending(Mutex<Option<(Update, Vec<u8>)>>);

fn asset_url(version: &str, filename: &str, url: &Url) -> bool {
    let expected =
        format!("https://github.com/deckoparty/deckoland/releases/download/v{version}/{filename}");
    url.as_str() == expected
}

fn stable_version(value: &str) -> bool {
    let pieces: Vec<_> = value.split('.').collect();
    pieces.len() == 3
        && pieces.iter().all(|n| {
            !n.is_empty()
                && n.bytes().all(|b| b.is_ascii_digit())
                && (n.len() == 1 || !n.starts_with('0'))
        })
}

fn allowed(update: &Update) -> bool {
    #[cfg(target_os = "macos")]
    let filename = "deckoland-macos-universal.app.tar.gz";
    #[cfg(target_os = "windows")]
    let filename = "deckoland-windows-x64-setup.exe";
    stable_version(&update.version) && asset_url(&update.version, filename, &update.download_url)
}

fn restricted_client(client: ClientBuilder) -> ClientBuilder {
    client.https_only(true).redirect(Policy::custom(|attempt| {
        let next = attempt.url();
        if attempt.previous().len() <= 5
            && next.scheme() == "https"
            && next.port().is_none()
            && next.username().is_empty()
            && next.password().is_none()
            && matches!(
                next.host_str(),
                Some(
                    "github.com"
                        | "release-assets.githubusercontent.com"
                        | "objects.githubusercontent.com"
                        | "github-releases.githubusercontent.com"
                )
            )
        {
            attempt.follow()
        } else {
            attempt.error("unexpected GitHub release redirect")
        }
    }))
}

async fn stage(app: &AppHandle) -> Result<Option<(Update, Vec<u8>)>, tauri_plugin_updater::Error> {
    let updater = app
        .updater_builder()
        .endpoints(vec![Url::parse(FEED).expect("fixed HTTPS update feed")])?
        .timeout(TIMEOUT)
        .configure_client(restricted_client)
        .restart_after_install(false)
        .build()?;
    let Some(update) = updater.check().await?.filter(allowed) else {
        return Ok(None);
    };

    // Stream only up to the cap. The plugin verifies the downloaded bytes and
    // binds them to the announced version; install() repeats that verification.
    let mut response = restricted_client(ClientBuilder::new())
        .timeout(TIMEOUT)
        .build()?
        .get(update.download_url.clone())
        .send()
        .await?
        .error_for_status()?;
    if response
        .content_length()
        .is_some_and(|bytes| bytes > MAX_BYTES as u64)
    {
        return Ok(None);
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if chunk.len() > MAX_BYTES - bytes.len() {
            return Ok(None);
        }
        bytes.extend_from_slice(&chunk);
    }
    update.verify(&bytes)?;
    Ok(Some((update, bytes)))
}

pub fn start(app: &mut App) -> tauri::Result<()> {
    let Some(public_key) =
        option_env!("DECKOLAND_UPDATER_PUBLIC_KEY").filter(|key| !key.trim().is_empty())
    else {
        return Ok(());
    };
    app.handle().plugin(
        tauri_plugin_updater::Builder::new()
            .pubkey(public_key)
            .build(),
    )?;
    app.manage(Pending::default());
    let app = app.handle().clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(CHECK_DELAY).await;
        loop {
            match stage(&app).await {
                Ok(Some(package)) => {
                    if let Ok(mut pending) = app.state::<Pending>().0.lock() {
                        *pending = Some(package);
                    }
                    return;
                }
                Ok(None) => {}
                Err(err) => eprintln!("Deckoland update check: {err}"),
            }
            tokio::time::sleep(CHECK_INTERVAL).await;
        }
    });
    Ok(())
}

/// Invoked only after the running app has been asked to exit. If no verified
/// package is ready, don't delay quitting for a request or an unfinished download.
pub fn on_exit(app: &AppHandle) {
    let Some(state) = app.try_state::<Pending>() else {
        return;
    };
    let Ok(mut pending) = state.0.lock() else {
        return;
    };
    let Some((update, bytes)) = pending.take() else {
        return;
    };
    drop(pending);
    if let Err(err) = update.install(bytes) {
        eprintln!("Deckoland update could not be installed: {err}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_stable_release_assets_for_the_same_version() {
        for (version, asset, url, expected) in [
            (
                "0.5.1",
                "update.bin",
                "https://github.com/deckoparty/deckoland/releases/download/v0.5.1/update.bin",
                true,
            ),
            (
                "0.5.1",
                "update.bin",
                "https://github.com/deckoparty/deckoland/releases/download/v0.5.0/update.bin",
                false,
            ),
            (
                "0.5.1",
                "update.bin",
                "https://github.com/other/deckoland/releases/download/v0.5.1/update.bin",
                false,
            ),
            (
                "0.5.1",
                "update.bin",
                "http://github.com/deckoparty/deckoland/releases/download/v0.5.1/update.bin",
                false,
            ),
            (
                "0.5.1",
                "update.bin",
                "https://github.com/deckoparty/deckoland/releases/download/v0.5.1/update.bin?x=1",
                false,
            ),
        ] {
            assert_eq!(
                asset_url(version, asset, &Url::parse(url).unwrap()),
                expected
            );
        }
        assert!(stable_version("0.5.1"));
        for invalid in [
            "0.5.1-beta.1",
            "0.05.1",
            "v0.5.1",
            "0.5",
            "1.2.3.4",
            "1.-2.3",
        ] {
            assert!(!stable_version(invalid), "{invalid}");
        }
    }
}
