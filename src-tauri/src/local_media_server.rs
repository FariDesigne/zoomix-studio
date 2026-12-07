use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

struct ServerState {
    port: u16,
    files: Arc<Mutex<HashMap<String, PathBuf>>>,
}

static SERVER_INSTANCE: OnceLock<Result<ServerState, String>> = OnceLock::new();
static TOKEN_COUNTER: AtomicU64 = AtomicU64::new(1);

fn ensure_server() -> Result<&'static ServerState, String> {
    let res = SERVER_INSTANCE.get_or_init(|| {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Failed to bind local media server: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Failed to query local media server port: {e}"))?
            .port();
        let files: Arc<Mutex<HashMap<String, PathBuf>>> = Arc::new(Mutex::new(HashMap::new()));
        let files_bg = files.clone();

        std::thread::Builder::new()
            .name("zoomix-media-http".to_string())
            .spawn(move || {
                for incoming in listener.incoming() {
                    let Ok(stream) = incoming else {
                        continue;
                    };
                    let files_req = files_bg.clone();
                    std::thread::spawn(move || {
                        let _ = handle_connection(stream, files_req);
                    });
                }
            })
            .map_err(|e| format!("Failed to spawn local media server thread: {e}"))?;

        Ok(ServerState { port, files })
    });

    match res {
        Ok(state) => Ok(state),
        Err(err) => Err(err.clone()),
    }
}

pub fn register_recording_file(path: PathBuf) -> Result<String, String> {
    let state = ensure_server()?;
    let seq = TOKEN_COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let token = format!("rec-{seq}-{nanos}.mp4");
    {
        let mut guard = state.files.lock().unwrap_or_else(|e| e.into_inner());
        guard.insert(token.clone(), path);
    }
    Ok(format!("http://127.0.0.1:{}/media/{}", state.port, token))
}

fn is_valid_token(token: &str) -> bool {
    !token.is_empty()
        && token.len() <= 128
        && !token.contains("..")
        && token
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

fn parse_byte_range(header_val: &str, file_len: u64) -> Option<(u64, u64)> {
    let raw = header_val.trim();
    let spec = raw.strip_prefix("bytes=")?.split(',').next()?.trim();
    let (start_s, end_s) = spec.split_once('-')?;
    if file_len == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix: u64 = end_s.trim().parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let take = suffix.min(file_len);
        return Some((file_len - take, file_len - 1));
    }
    let start: u64 = start_s.trim().parse().ok()?;
    if start >= file_len {
        return None;
    }
    let end = if end_s.trim().is_empty() {
        file_len - 1
    } else {
        let parsed_end: u64 = end_s.trim().parse().ok()?;
        parsed_end.min(file_len - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

fn write_cors_headers(out: &mut String) {
    out.push_str("Access-Control-Allow-Origin: *\r\n");
    out.push_str("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
    out.push_str("Access-Control-Allow-Headers: Range, Content-Type\r\n");
    out.push_str("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\n");
    out.push_str("Accept-Ranges: bytes\r\n");
    out.push_str("Cache-Control: no-store\r\n");
    out.push_str("Connection: close\r\n");
}

fn send_simple_response(stream: &mut TcpStream, status: &str) -> std::io::Result<()> {
    let mut hdr = format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\n");
    write_cors_headers(&mut hdr);
    hdr.push_str("\r\n");
    stream.write_all(hdr.as_bytes())
}

fn handle_connection(
    mut stream: TcpStream,
    files: Arc<Mutex<HashMap<String, PathBuf>>>,
) -> std::io::Result<()> {
    let _ = stream.set_nodelay(true);
    let cloned = stream.try_clone()?;
    let mut reader = BufReader::new(cloned);

    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_ascii_uppercase();
    let raw_target = parts.next().unwrap_or("");
    let path_only = raw_target.split('?').next().unwrap_or("");

    let mut range_header: Option<String> = None;
    let mut header_bytes = 0usize;
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        header_bytes += n;
        if n == 0 || line == "\r\n" || line == "\n" || header_bytes > 16384 {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("range") {
                range_header = Some(v.trim().to_string());
            }
        }
    }

    if method == "OPTIONS" {
        let mut hdr = String::from("HTTP/1.1 204 No Content\r\nAccess-Control-Max-Age: 86400\r\n");
        write_cors_headers(&mut hdr);
        hdr.push_str("\r\n");
        return stream.write_all(hdr.as_bytes());
    }

    if method != "GET" && method != "HEAD" {
        return send_simple_response(&mut stream, "405 Method Not Allowed");
    }

    let Some(token) = path_only.strip_prefix("/media/") else {
        return send_simple_response(&mut stream, "404 Not Found");
    };
    if !is_valid_token(token) {
        return send_simple_response(&mut stream, "404 Not Found");
    }

    let file_path = {
        let guard = files.lock().unwrap_or_else(|e| e.into_inner());
        guard.get(token).cloned()
    };
    let Some(file_path) = file_path else {
        return send_simple_response(&mut stream, "404 Not Found");
    };

    let Ok(mut file) = File::open(&file_path) else {
        return send_simple_response(&mut stream, "404 Not Found");
    };
    let Ok(meta) = file.metadata() else {
        return send_simple_response(&mut stream, "500 Internal Server Error");
    };
    let total_len = meta.len();

    let (status_line, start, end, is_partial) = if let Some(ref rng) = range_header {
        match parse_byte_range(rng, total_len) {
            Some((s, e)) => ("206 Partial Content", s, e, true),
            None => {
                let mut hdr = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total_len}\r\nContent-Length: 0\r\n"
                );
                write_cors_headers(&mut hdr);
                hdr.push_str("\r\n");
                return stream.write_all(hdr.as_bytes());
            }
        }
    } else if total_len > 0 {
        ("200 OK", 0, total_len - 1, false)
    } else {
        ("200 OK", 0, 0, false)
    };

    let body_len = if total_len == 0 { 0 } else { end - start + 1 };

    let mut hdr = format!(
        "HTTP/1.1 {status_line}\r\nContent-Type: video/mp4\r\nContent-Length: {body_len}\r\n"
    );
    if is_partial {
        hdr.push_str(&format!("Content-Range: bytes {start}-{end}/{total_len}\r\n"));
    }
    write_cors_headers(&mut hdr);
    hdr.push_str("\r\n");
    stream.write_all(hdr.as_bytes())?;

    if method == "HEAD" || body_len == 0 {
        return Ok(());
    }

    file.seek(SeekFrom::Start(start))?;
    let mut remaining = body_len;
    let mut buf = vec![0u8; 128 * 1024];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        let n = file.read(&mut buf[..to_read])?;
        if n == 0 {
            break;
        }
        stream.write_all(&buf[..n])?;
        remaining -= n as u64;
    }

    Ok(())
}
