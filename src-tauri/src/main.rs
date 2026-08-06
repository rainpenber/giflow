// Windows：始终无控制台，避免协议唤起第二进程时闪出黑色终端（含 debug / tauri dev）。
#![cfg_attr(windows, windows_subsystem = "windows")]

fn main() {
    let cli_debug = std::env::args().any(|a| a == "--debug");
    giflow_lib::run(cli_debug)
}
