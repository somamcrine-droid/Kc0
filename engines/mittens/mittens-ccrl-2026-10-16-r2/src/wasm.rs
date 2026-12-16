use crate::board::Board;
use crate::neural;
use crate::search::Searcher;
use std::sync::OnceLock;
use wasm_bindgen::prelude::*;

static EMBEDDED_NETWORK: OnceLock<Result<u64, String>> = OnceLock::new();

#[wasm_bindgen]
pub fn search(fen: &str, time_ms: u32, depth: u8) -> Result<String, JsValue> {
    let network = EMBEDDED_NETWORK.get_or_init(neural::cargar_embebida);
    if let Err(error) = network {
        return Err(JsValue::from_str(error));
    }
    neural::set_activa(true);

    let board = Board::from_fen(fen).map_err(|error| JsValue::from_str(&error))?;
    let mut searcher = Searcher::new(32);
    let started_at = js_sys::Date::now();
    let (best_move, score, completed_depth) = searcher.search_time(
        &board,
        Some(u64::from(time_ms.clamp(10, 120_000))),
        i32::from(depth.clamp(1, 32)),
        |_, _, _, _, _| {},
    );
    let elapsed_ms = (js_sys::Date::now() - started_at).max(0.0) as u128;
    let principal_variation = searcher
        .extraer_pv(&board, 12)
        .iter()
        .map(|move_| move_.to_uci())
        .collect::<Vec<_>>()
        .join(" ");
    let best_move = best_move
        .map(|move_| move_.to_uci())
        .unwrap_or_else(|| "0000".to_string());

    Ok(format!(
        "{}|{}|{}|{}|{}|{}",
        best_move, score, completed_depth, searcher.nodes, elapsed_ms, principal_variation
    ))
}
