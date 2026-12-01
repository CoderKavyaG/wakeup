#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    wakeup_companion_lib::run();
}
