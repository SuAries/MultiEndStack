fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["api_request", "desktop_diagnostics"]),
    )).expect("failed to build MultiEndStack desktop resources");
}
