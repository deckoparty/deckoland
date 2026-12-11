fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "start_walk",
            "get_walk_info",
            "get_walk_scan",
            "set_walk_hit",
            "go_home",
            "open_item",
        ]),
    ))
    .expect("Deckoland build permissions");
}
