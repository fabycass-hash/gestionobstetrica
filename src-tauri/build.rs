fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("touch.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("fr_touch");
        println!("cargo:rustc-link-lib=framework=LocalAuthentication");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rerun-if-changed=touch.m");
    }
    tauri_build::build()
}
