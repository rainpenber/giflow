// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let cli_debug = std::env::args().any(|a| a == "--debug");
    giflow_lib::run(cli_debug)
}
