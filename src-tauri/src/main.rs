// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use nexus_lib::helper::ElevatedOp;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    // Elevated one-shot helper mode: perform the operation and exit, no UI.
    if let Some(op) = ElevatedOp::parse(&args) {
        let code = match op {
            Ok(op) => match op.execute() {
                Ok(()) => 0,
                Err(e) => {
                    eprintln!("{e}");
                    1
                }
            },
            Err(e) => {
                eprintln!("{e}");
                2
            }
        };
        std::process::exit(code);
    }
    nexus_lib::run();
}
