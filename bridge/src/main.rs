use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::path::PathBuf;

const MAX_MESSAGE_SIZE: usize = 1024 * 1024;

#[derive(Debug, Deserialize)]
struct IncomingMessage {
    #[serde(rename = "type")]
    message_type: String,
    profile_id: String,
    snapshot: Value,
}

#[derive(Debug, Serialize)]
struct HostResponse {
    ok: bool,
    message: String,
    profile_id: Option<String>,
}

fn database_path() -> io::Result<PathBuf> {
    let local_app_data = env::var("LOCALAPPDATA")
        .map_err(|_| io::Error::new(
            io::ErrorKind::NotFound,
            "LOCALAPPDATA environment variable not found",
        ))?;

    let directory = PathBuf::from(local_app_data)
        .join("Claude Usage Monitor");

    fs::create_dir_all(&directory)?;

    Ok(directory.join("usage.db"))
}

fn initialize_database(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute(
        "
        CREATE TABLE IF NOT EXISTS account_snapshots (
            profile_id TEXT PRIMARY KEY,
            snapshot_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        )
        ",
        [],
    )?;

    Ok(())
}

fn validate_message(message: &IncomingMessage) -> Result<(), String> {
    if message.message_type != "snapshot" {
        return Err("Unsupported message type".into());
    }

    let id = message.profile_id.trim();

    if id.is_empty() || id.len() > 64 {
        return Err("Invalid profile_id".into());
    }

    if !id.chars().all(|c| {
        c.is_ascii_alphanumeric() || c == '-' || c == '_'
    }) {
        return Err("Invalid characters in profile_id".into());
    }

    let snapshot = &message.snapshot;

    if !snapshot.is_object() {
        return Err("Snapshot must be a JSON object".into());
    }

    Ok(())
}

fn save_snapshot(
    conn: &Connection,
    message: &IncomingMessage,
) -> Result<(), String> {
    validate_message(message)?;

    let json = serde_json::to_string(&message.snapshot)
        .map_err(|e| e.to_string())?;

    let updated_at = message.snapshot
        .get("lastUpdated")
        .and_then(Value::as_i64)
        .unwrap_or_else(|| {
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as i64
        });

    conn.execute(
        "
        INSERT INTO account_snapshots
            (profile_id, snapshot_json, updated_at)
        VALUES (?1, ?2, ?3)
        ON CONFLICT(profile_id) DO UPDATE SET
            snapshot_json = excluded.snapshot_json,
            updated_at = excluded.updated_at
        ",
        params![
            message.profile_id,
            json,
            updated_at
        ],
    )
    .map_err(|e| e.to_string())?;

        // Tulis juga satu file JSON per akun untuk dibaca mod Windhawk.
    // Tulis ke file sementara lalu rename, supaya pembaca tidak pernah melihat file setengah jadi.
    let dir = database_path()
        .map_err(|e| e.to_string())?
        .parent()
        .map(|p| p.to_path_buf())
        .ok_or_else(|| "Database path has no parent".to_string())?;

    let id = message.profile_id.trim();
    let final_path = dir.join(format!("{id}.json"));
    let temp_path = dir.join(format!("{id}.json.tmp"));

    fs::write(&temp_path, &json).map_err(|e| e.to_string())?;
    fs::rename(&temp_path, &final_path).map_err(|e| e.to_string())?;

    Ok(())
}

fn read_message<R: Read>(reader: &mut R) -> io::Result<Option<Vec<u8>>> {
    let mut header = [0u8; 4];

    let mut first_byte = [0u8; 1];

    match reader.read(&mut first_byte)? {
        0 => return Ok(None),
        _ => header[0] = first_byte[0],
    }

    reader.read_exact(&mut header[1..])?;

    let length = u32::from_le_bytes(header) as usize;

    if length == 0 || length > MAX_MESSAGE_SIZE {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Invalid message size",
        ));
    }

    let mut payload = vec![0u8; length];

    reader.read_exact(&mut payload)?;

    Ok(Some(payload))
}

fn write_response<W: Write>(
    writer: &mut W,
    response: &HostResponse,
) -> io::Result<()> {
    let payload = serde_json::to_vec(response)
        .map_err(io::Error::other)?;

    let length = payload.len() as u32;

    writer.write_all(&length.to_le_bytes())?;
    writer.write_all(&payload)?;
    writer.flush()?;

    Ok(())
}

fn main() -> io::Result<()> {
    let db_path = database_path()?;

    let conn = Connection::open(db_path)
        .map_err(io::Error::other)?;

    initialize_database(&conn)
        .map_err(io::Error::other)?;

    let stdin = io::stdin();
    let stdout = io::stdout();

    let mut input = stdin.lock();
    let mut output = stdout.lock();

    while let Some(payload) = read_message(&mut input)? {
        let response = match serde_json::from_slice::<IncomingMessage>(&payload) {
            Ok(message) => {
                let profile_id = message.profile_id.clone();

                match save_snapshot(&conn, &message) {
                    Ok(()) => HostResponse {
                        ok: true,
                        message: "Snapshot saved".into(),
                        profile_id: Some(profile_id),
                    },
                    Err(error) => HostResponse {
                        ok: false,
                        message: error,
                        profile_id: Some(profile_id),
                    },
                }
            }
            Err(error) => HostResponse {
                ok: false,
                message: format!("Invalid JSON: {error}"),
                profile_id: None,
            },
        };

        write_response(&mut output, &response)?;
    }

    Ok(())
}
