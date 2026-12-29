use base64::{engine::general_purpose::STANDARD as B64, Engine};
use reqwest::Client;
use serde_json::{json, Value};

/// Media upload validation (Backblaze B2 Native API).
/// Never trust client MIME header alone — validate magic bytes & size <= 10 MB.
pub const MAX_UPLOAD_BYTES: usize = 10 * 1024 * 1024;
const CACHE_CONTROL_ENCODED: &str = "public%2C%20max-age%3D31536000%2C%20immutable";

pub fn validate_image_magic(bytes: &[u8]) -> Option<&'static str> {
    if bytes.is_empty() || bytes.len() > MAX_UPLOAD_BYTES {
        return None;
    }
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some("image/jpeg");
    }
    if bytes.len() >= 8 && bytes[0..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] {
        return Some("image/png");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 12
        && &bytes[4..8] == b"ftyp"
        && (&bytes[8..12] == b"avif" || &bytes[8..12] == b"avis")
    {
        return Some("image/avif");
    }
    let head = std::str::from_utf8(&bytes[..bytes.len().min(200)]).unwrap_or("");
    if head.trim_start().starts_with("<svg") || head.contains("<svg") {
        return Some("image/svg+xml");
    }
    None
}

pub fn build_b2_public_url(cdn_base: &str, filename: &str) -> String {
    let base = cdn_base.trim_end_matches('/');
    let clean = filename.trim_start_matches('/').replace("..", "");
    format!("{base}/{clean}")
}

#[derive(Clone, Debug)]
pub struct B2Auth {
    pub auth_token: String,
    pub api_url: String,
    pub download_url: String,
    pub bucket_id: String,
}

pub async fn b2_authorize(
    client: &Client,
    key_id: &str,
    app_key: &str,
    configured_bucket_id: &str,
) -> Result<B2Auth, String> {
    if key_id.is_empty() || app_key.is_empty() {
        return Err("Backblaze B2 credentials are not configured".into());
    }
    let basic = B64.encode(format!("{key_id}:{app_key}"));
    let resp = client
        .get("https://api.backblazeb2.com/b2api/v3/b2_authorize_account")
        .header("Authorization", format!("Basic {basic}"))
        .send()
        .await
        .map_err(|e| format!("B2 authorize request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("B2 authorize HTTP {}", resp.status()));
    }
    let v: Value = resp
        .json()
        .await
        .map_err(|e| format!("B2 authorize JSON error: {e}"))?;
    let auth_token = v["authorizationToken"]
        .as_str()
        .ok_or("Missing B2 authorizationToken")?
        .to_string();
    let api_url = v["apiInfo"]["storageApi"]["apiUrl"]
        .as_str()
        .ok_or("Missing B2 apiUrl")?
        .to_string();
    let download_url = v["apiInfo"]["storageApi"]["downloadUrl"]
        .as_str()
        .ok_or("Missing B2 downloadUrl")?
        .to_string();
    let bucket_id = if !configured_bucket_id.is_empty() {
        configured_bucket_id.to_string()
    } else {
        v["apiInfo"]["storageApi"]["bucketId"]
            .as_str()
            .unwrap_or_default()
            .to_string()
    };
    Ok(B2Auth {
        auth_token,
        api_url,
        download_url,
        bucket_id,
    })
}

pub async fn b2_upload_bytes(
    client: &Client,
    auth: &B2Auth,
    remote_path: &str,
    mime_type: &str,
    bytes: Vec<u8>,
) -> Result<String, String> {
    let up_resp = client
        .post(format!("{}/b2api/v3/b2_get_upload_url", auth.api_url))
        .header("Authorization", &auth.auth_token)
        .json(&json!({ "bucketId": auth.bucket_id }))
        .send()
        .await
        .map_err(|e| format!("B2 get_upload_url failed: {e}"))?;
    if !up_resp.status().is_success() {
        return Err(format!("B2 get_upload_url HTTP {}", up_resp.status()));
    }
    let up_json: Value = up_resp
        .json()
        .await
        .map_err(|e| format!("B2 get_upload_url JSON error: {e}"))?;
    let upload_url = up_json["uploadUrl"]
        .as_str()
        .ok_or("Missing B2 uploadUrl")?;
    let upload_token = up_json["authorizationToken"]
        .as_str()
        .ok_or("Missing B2 upload authorizationToken")?;

    let put_resp = client
        .post(upload_url)
        .header("Authorization", upload_token)
        .header("X-Bz-File-Name", remote_path)
        .header("Content-Type", mime_type)
        .header("X-Bz-Content-Sha1", "do_not_verify")
        .header("X-Bz-Info-b2-cache-control", CACHE_CONTROL_ENCODED)
        .body(bytes)
        .send()
        .await
        .map_err(|e| format!("B2 upload failed: {e}"))?;
    if !put_resp.status().is_success() {
        return Err(format!("B2 upload HTTP {}", put_resp.status()));
    }
    let put_json: Value = put_resp
        .json()
        .await
        .map_err(|e| format!("B2 upload JSON error: {e}"))?;
    Ok(put_json["fileId"].as_str().unwrap_or_default().to_string())
}

pub async fn b2_signed_preview_url(
    client: &Client,
    auth: &B2Auth,
    bucket_name: &str,
    remote_path: &str,
    ttl_seconds: i64,
) -> Result<String, String> {
    let resp = client
        .post(format!(
            "{}/b2api/v3/b2_get_download_authorization",
            auth.api_url
        ))
        .header("Authorization", &auth.auth_token)
        .json(&json!({
            "bucketId": auth.bucket_id,
            "fileNamePrefix": remote_path,
            "validDurationInSeconds": ttl_seconds
        }))
        .send()
        .await
        .map_err(|e| format!("B2 download auth failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("B2 download auth HTTP {}", resp.status()));
    }
    let v: Value = resp
        .json()
        .await
        .map_err(|e| format!("B2 download auth JSON error: {e}"))?;
    let dl_token = v["authorizationToken"]
        .as_str()
        .ok_or("Missing B2 download authorizationToken")?;
    Ok(format!(
        "{}/file/{}/{}?Authorization={}",
        auth.download_url, bucket_name, remote_path, dl_token
    ))
}

pub async fn b2_delete_by_name(
    client: &Client,
    auth: &B2Auth,
    remote_path: &str,
) -> Result<usize, String> {
    let list_resp = client
        .post(format!("{}/b2api/v3/b2_list_file_versions", auth.api_url))
        .header("Authorization", &auth.auth_token)
        .json(&json!({
            "bucketId": auth.bucket_id,
            "prefix": remote_path,
            "maxFileCount": 100
        }))
        .send()
        .await
        .map_err(|e| format!("B2 list_file_versions failed: {e}"))?;
    if !list_resp.status().is_success() {
        return Err(format!("B2 list_file_versions HTTP {}", list_resp.status()));
    }
    let v: Value = list_resp
        .json()
        .await
        .map_err(|e| format!("B2 list_file_versions JSON error: {e}"))?;
    let mut deleted = 0usize;
    if let Some(files) = v["files"].as_array() {
        for f in files {
            if f["fileName"].as_str() == Some(remote_path) {
                if let Some(file_id) = f["fileId"].as_str() {
                    let del_resp = client
                        .post(format!("{}/b2api/v3/b2_delete_file_version", auth.api_url))
                        .header("Authorization", &auth.auth_token)
                        .json(&json!({ "fileId": file_id, "fileName": remote_path }))
                        .send()
                        .await
                        .map_err(|e| format!("B2 delete failed: {e}"))?;
                    if del_resp.status().is_success() {
                        deleted += 1;
                    }
                }
            }
        }
    }
    Ok(deleted)
}

pub async fn b2_download_private(
    client: &Client,
    auth: &B2Auth,
    bucket_name: &str,
    remote_path: &str,
) -> Result<(Vec<u8>, String, Option<String>), (u16, String)> {
    let url = format!("{}/file/{}/{}", auth.download_url, bucket_name, remote_path);
    let resp = client
        .get(&url)
        .header("Authorization", &auth.auth_token)
        .send()
        .await
        .map_err(|e| (502, format!("B2 download failed: {e}")))?;
    let status = resp.status().as_u16();
    if status == 404 {
        return Err((404, "Image not found".into()));
    }
    if !resp.status().is_success() {
        return Err((status, format!("B2 download HTTP {status}")));
    }
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
        .unwrap_or_else(|| mime_from_ext(remote_path).to_string());
    let etag = resp
        .headers()
        .get("x-bz-content-sha1")
        .and_then(|v| v.to_str().ok())
        .map(|s| format!("\"{s}\""));
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| (502, format!("B2 read body failed: {e}")))?
        .to_vec();
    Ok((bytes, content_type, etag))
}

fn mime_from_ext(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".avif") {
        "image/avif"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else {
        "application/octet-stream"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_jpeg_and_png_magic_bytes() {
        assert_eq!(
            validate_image_magic(&[0xFF, 0xD8, 0xFF, 0xE0]),
            Some("image/jpeg")
        );
        assert_eq!(
            validate_image_magic(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
            Some("image/png")
        );
        assert_eq!(validate_image_magic(b"not an image"), None);
    }
}
