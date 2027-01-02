use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use base64::Engine;
use bytes::Bytes;
use sqlx::MySqlPool;
use whatsapp_rust::{
    wacore::{
        appstate::{hash::HashState, processor::AppStateMutationMAC},
        store::{
            error::{Result, StoreError},
            in_memory::InMemoryBackend,
            traits::{
                AppStateCommit, AppStateSyncKey, AppSyncStore, DeviceAccountTypeUpdate,
                DeviceListRecord, DeviceStore, LidPnMappingEntry, MsgSecretEntry, MsgSecretStore,
                PendingInboundKey, PendingInboundLease, PendingInboundMutation,
                PendingInboundPayload, PendingInboundRecord, PendingInboundRevision, ProtocolStore,
                SignalStore, StoredMessageSecret, TcTokenEntry, WasaApplyResult, WasaHydratedRoot,
                WasaRootUpdate,
            },
            Device,
        },
        types::labels::{ChatLabelsView, LabelCommit},
    },
    waproto::whatsapp::ADVEncryptionType,
};

use crate::services::whatsapp::{open_session_blob, seal_session_blob};

const NS_DEVICE: &str = "device";
const NS_IDENTITY: &str = "identity";
const NS_SESSION: &str = "session";
const NS_PREKEY: &str = "prekey";
const NS_SIGNED_PREKEY: &str = "signed_prekey";
const NS_SENDER_KEY: &str = "sender_key";
const NS_SYNC_KEY: &str = "sync_key";
const NS_APP_VERSION: &str = "app_version";
const NS_MUT_MAC: &str = "mut_mac";
const NS_LID_MAP: &str = "lid_map";
const NS_BASE_KEY: &str = "base_key";
const NS_DEVICE_LIST: &str = "device_list";
const NS_TC_TOKEN: &str = "tc_token";
const NS_SENT_MSG: &str = "sent_msg";
const NS_MSG_SECRET: &str = "msg_secret";

fn store_err<E: std::fmt::Display>(e: E) -> StoreError {
    StoreError::Database(e.to_string().into())
}

fn b64_enc(data: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(data)
}

fn b64_dec(s: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::STANDARD.decode(s).ok()
}

/// Persistent encrypted TiDB/MySQL implementation of all 5 `wacore` Backend traits.
/// Reads execute in-memory (0 RTT) while every durable write is encrypted at rest
/// using `seal_session_blob` and persisted to `wa_kv_store` in TiDB.
pub struct TiDbWaBackend {
    pool: MySqlPool,
    session_id: String,
    enc_key: String,
    mem: InMemoryBackend,
}

impl TiDbWaBackend {
    async fn put_raw(&self, ns: &str, key: &str, plaintext: &str) -> Result<()> {
        let enc = seal_session_blob(plaintext, &self.enc_key);
        sqlx::query(
            "INSERT INTO wa_kv_store (session_id, namespace, entry_key, value_enc, updated_at) \
             VALUES (?, ?, ?, ?, NOW()) \
             ON DUPLICATE KEY UPDATE value_enc = VALUES(value_enc), updated_at = NOW()",
        )
        .bind(&self.session_id)
        .bind(ns)
        .bind(key)
        .bind(&enc)
        .execute(&self.pool)
        .await
        .map_err(store_err)?;
        Ok(())
    }

    async fn del_raw(&self, ns: &str, key: &str) -> Result<()> {
        sqlx::query(
            "DELETE FROM wa_kv_store WHERE session_id = ? AND namespace = ? AND entry_key = ?",
        )
        .bind(&self.session_id)
        .bind(ns)
        .bind(key)
        .execute(&self.pool)
        .await
        .map_err(store_err)?;
        Ok(())
    }

    async fn del_prefix(&self, ns: &str, prefix: &str) -> Result<()> {
        sqlx::query(
            "DELETE FROM wa_kv_store WHERE session_id = ? AND namespace = ? AND entry_key LIKE ?",
        )
        .bind(&self.session_id)
        .bind(ns)
        .bind(format!("{prefix}%"))
        .execute(&self.pool)
        .await
        .map_err(store_err)?;
        Ok(())
    }

    /// Loads and decrypts all persisted WhatsApp session state from TiDB into memory.
    /// Returns `(backend, has_saved_device)`.
    pub async fn load_or_create(
        pool: MySqlPool,
        session_id: String,
        enc_key: String,
    ) -> Result<(Self, bool)> {
        let backend = Self {
            pool: pool.clone(),
            session_id: session_id.clone(),
            enc_key: enc_key.clone(),
            mem: InMemoryBackend::new(),
        };

        let rows: Vec<(String, String, String)> = sqlx::query_as(
            "SELECT namespace, entry_key, value_enc FROM wa_kv_store WHERE session_id = ?",
        )
        .bind(&session_id)
        .fetch_all(&pool)
        .await
        .map_err(store_err)?;

        let mut has_device = false;
        for (ns, key, enc) in rows {
            let Some(plain) = open_session_blob(&enc, &enc_key) else {
                continue;
            };
            match ns.as_str() {
                NS_DEVICE => {
                    if let Ok(dev) = serde_json::from_str::<Device>(&plain) {
                        if dev.pn.is_some() || dev.lid.is_some() {
                            has_device = true;
                        }
                        let _ = backend.mem.save(&dev).await;
                    }
                }
                NS_IDENTITY => {
                    if let Some(bytes) = b64_dec(&plain) {
                        if let Ok(arr) = <[u8; 32]>::try_from(bytes.as_slice()) {
                            let _ = backend.mem.put_identity(&key, arr).await;
                        }
                    }
                }
                NS_SESSION => {
                    if let Some(bytes) = b64_dec(&plain) {
                        let _ = backend.mem.put_session(&key, &bytes).await;
                    }
                }
                NS_PREKEY => {
                    if let (Ok(id), Some(bytes)) = (key.parse::<u32>(), b64_dec(&plain)) {
                        let _ = backend.mem.store_prekey(id, &bytes, false).await;
                    }
                }
                NS_SIGNED_PREKEY => {
                    if let (Ok(id), Some(bytes)) = (key.parse::<u32>(), b64_dec(&plain)) {
                        let _ = backend.mem.store_signed_prekey(id, &bytes).await;
                    }
                }
                NS_SENDER_KEY => {
                    if let Some(bytes) = b64_dec(&plain) {
                        let _ = backend.mem.put_sender_key(&key, &bytes).await;
                    }
                }
                NS_SYNC_KEY => {
                    if let (Some(kid), Ok(sk)) = (b64_dec(&key), serde_json::from_str::<AppStateSyncKey>(&plain)) {
                        let _ = backend.mem.set_sync_key(&kid, sk).await;
                    }
                }
                NS_APP_VERSION => {
                    if let Ok(st) = serde_json::from_str::<HashState>(&plain) {
                        let _ = backend.mem.set_version(&key, st).await;
                    }
                }
                NS_MUT_MAC => {
                    if let (Some((name, _idx)), Ok(mac)) = (key.split_once('|'), serde_json::from_str::<AppStateMutationMAC>(&plain)) {
                        let _ = backend.mem.put_mutation_macs(name, 0, &[mac]).await;
                    }
                }
                NS_LID_MAP => {
                    if let Ok(entry) = serde_json::from_str::<LidPnMappingEntry>(&plain) {
                        let _ = backend.mem.put_lid_mapping(&entry).await;
                    }
                }
                NS_BASE_KEY => {
                    if let (Some((addr, msg_id)), Some(bytes)) = (key.split_once('|'), b64_dec(&plain)) {
                        let _ = backend.mem.save_base_key(addr, msg_id, &bytes).await;
                    }
                }
                NS_DEVICE_LIST => {
                    if let Ok(rec) = serde_json::from_str::<DeviceListRecord>(&plain) {
                        let _ = backend.mem.update_device_list(rec).await;
                    }
                }
                NS_TC_TOKEN => {
                    if let Ok(entry) = serde_json::from_str::<TcTokenEntry>(&plain) {
                        let _ = backend.mem.put_tc_token(&key, &entry).await;
                    }
                }
                NS_SENT_MSG => {
                    if let (Some((chat, mid)), Some(bytes)) = (key.split_once('|'), b64_dec(&plain)) {
                        let _ = backend.mem.store_sent_message(chat, mid, &bytes).await;
                    }
                }
                NS_MSG_SECRET => {
                    if let Ok(v) = serde_json::from_str::<serde_json::Value>(&plain) {
                        if let (Some(chat), Some(sender), Some(msg_id), Some(sec_b64)) = (
                            v.get("chat").and_then(|x| x.as_str()),
                            v.get("sender").and_then(|x| x.as_str()),
                            v.get("msg_id").and_then(|x| x.as_str()),
                            v.get("secret").and_then(|x| x.as_str()),
                        ) {
                            if let Some(sb) = b64_dec(sec_b64) {
                                if let Ok(arr) = <[u8; 32]>::try_from(sb.as_slice()) {
                                    let _ = backend.mem.put_msg_secret(chat, sender, msg_id, &arr).await;
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
        }

        Ok((backend, has_device))
    }

    pub async fn clear_session_in_tidb(pool: &MySqlPool, session_id: &str) {
        let _ = sqlx::query("DELETE FROM wa_kv_store WHERE session_id = ?")
            .bind(session_id)
            .execute(pool)
            .await;
    }

    /// Acquire a distributed lease lock in TiDB so two instances don't run the same session.
    pub async fn try_acquire_lock(pool: &MySqlPool, session_id: &str, instance_id: &str) -> bool {
        let _ = sqlx::query(
            "INSERT INTO wa_instance_lock (session_id, instance_id, lease_until, updated_at) \
             VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 45 SECOND), NOW()) \
             ON DUPLICATE KEY UPDATE \
               instance_id = IF(lease_until < NOW() OR instance_id = VALUES(instance_id), VALUES(instance_id), instance_id), \
               lease_until = IF(lease_until < NOW() OR instance_id = VALUES(instance_id), VALUES(lease_until), lease_until), \
               updated_at = NOW()",
        )
        .bind(session_id)
        .bind(instance_id)
        .execute(pool)
        .await;

        let holder: Option<(String,)> =
            sqlx::query_as("SELECT instance_id FROM wa_instance_lock WHERE session_id = ? LIMIT 1")
                .bind(session_id)
                .fetch_optional(pool)
                .await
                .ok()
                .flatten();

        matches!(holder, Some((h,)) if h == instance_id)
    }

    pub async fn renew_lock(pool: &MySqlPool, session_id: &str, instance_id: &str) {
        let _ = sqlx::query(
            "UPDATE wa_instance_lock SET lease_until = DATE_ADD(NOW(), INTERVAL 45 SECOND), updated_at = NOW() \
             WHERE session_id = ? AND instance_id = ?",
        )
        .bind(session_id)
        .bind(instance_id)
        .execute(pool)
        .await;
    }

    pub async fn release_lock(pool: &MySqlPool, session_id: &str, instance_id: &str) {
        let _ = sqlx::query("DELETE FROM wa_instance_lock WHERE session_id = ? AND instance_id = ?")
            .bind(session_id)
            .bind(instance_id)
            .execute(pool)
            .await;
    }
}

#[async_trait]
impl SignalStore for TiDbWaBackend {
    async fn put_identity(&self, address: &str, key: [u8; 32]) -> Result<()> {
        self.mem.put_identity(address, key).await?;
        self.put_raw(NS_IDENTITY, address, &b64_enc(&key)).await
    }

    async fn put_identities_batch(&self, identities: &[(Arc<str>, [u8; 32])]) -> Result<()> {
        self.mem.put_identities_batch(identities).await?;
        for (addr, key) in identities {
            self.put_raw(NS_IDENTITY, addr, &b64_enc(key)).await?;
        }
        Ok(())
    }

    async fn load_identity(&self, address: &str) -> Result<Option<[u8; 32]>> {
        self.mem.load_identity(address).await
    }

    async fn load_identities_batch(
        &self,
        addresses: &[Arc<str>],
    ) -> Result<Option<Vec<(Arc<str>, [u8; 32])>>> {
        self.mem.load_identities_batch(addresses).await
    }

    async fn delete_identity(&self, address: &str) -> Result<()> {
        self.mem.delete_identity(address).await?;
        self.del_raw(NS_IDENTITY, address).await
    }

    async fn get_session(&self, address: &str) -> Result<Option<Bytes>> {
        self.mem.get_session(address).await
    }

    async fn put_session(&self, address: &str, session: &[u8]) -> Result<()> {
        self.mem.put_session(address, session).await?;
        self.put_raw(NS_SESSION, address, &b64_enc(session)).await
    }

    async fn put_sessions_batch(&self, sessions: &[(Arc<str>, Bytes)]) -> Result<()> {
        self.mem.put_sessions_batch(sessions).await?;
        for (addr, sess) in sessions {
            self.put_raw(NS_SESSION, addr, &b64_enc(sess)).await?;
        }
        Ok(())
    }

    async fn delete_session(&self, address: &str) -> Result<()> {
        self.mem.delete_session(address).await?;
        self.del_raw(NS_SESSION, address).await
    }

    async fn store_prekey(&self, id: u32, record: &[u8], uploaded: bool) -> Result<()> {
        self.mem.store_prekey(id, record, uploaded).await?;
        self.put_raw(NS_PREKEY, &id.to_string(), &b64_enc(record)).await
    }

    async fn load_prekey(&self, id: u32) -> Result<Option<Bytes>> {
        self.mem.load_prekey(id).await
    }

    async fn mark_prekeys_uploaded(&self, ids: &[u32]) -> Result<()> {
        self.mem.mark_prekeys_uploaded(ids).await
    }

    async fn remove_prekey(&self, id: u32) -> Result<()> {
        self.mem.remove_prekey(id).await?;
        self.del_raw(NS_PREKEY, &id.to_string()).await
    }

    async fn get_max_prekey_id(&self) -> Result<u32> {
        self.mem.get_max_prekey_id().await
    }

    async fn store_signed_prekey(&self, id: u32, record: &[u8]) -> Result<()> {
        self.mem.store_signed_prekey(id, record).await?;
        self.put_raw(NS_SIGNED_PREKEY, &id.to_string(), &b64_enc(record)).await
    }

    async fn load_signed_prekey(&self, id: u32) -> Result<Option<Vec<u8>>> {
        self.mem.load_signed_prekey(id).await
    }

    async fn load_all_signed_prekeys(&self) -> Result<Vec<(u32, Vec<u8>)>> {
        self.mem.load_all_signed_prekeys().await
    }

    async fn remove_signed_prekey(&self, id: u32) -> Result<()> {
        self.mem.remove_signed_prekey(id).await?;
        self.del_raw(NS_SIGNED_PREKEY, &id.to_string()).await
    }

    async fn put_sender_key(&self, address: &str, record: &[u8]) -> Result<()> {
        self.mem.put_sender_key(address, record).await?;
        self.put_raw(NS_SENDER_KEY, address, &b64_enc(record)).await
    }

    async fn get_sender_key(&self, address: &str) -> Result<Option<Vec<u8>>> {
        self.mem.get_sender_key(address).await
    }

    async fn delete_sender_key(&self, address: &str) -> Result<()> {
        self.mem.delete_sender_key(address).await?;
        self.del_raw(NS_SENDER_KEY, address).await
    }
}

#[async_trait]
impl AppSyncStore for TiDbWaBackend {
    async fn get_sync_key(&self, key_id: &[u8]) -> Result<Option<AppStateSyncKey>> {
        self.mem.get_sync_key(key_id).await
    }

    async fn set_sync_key(&self, key_id: &[u8], key: AppStateSyncKey) -> Result<()> {
        self.mem.set_sync_key(key_id, key.clone()).await?;
        let json = serde_json::to_string(&key).map_err(store_err)?;
        self.put_raw(NS_SYNC_KEY, &b64_enc(key_id), &json).await
    }

    async fn get_version(&self, name: &str) -> Result<Option<HashState>> {
        self.mem.get_version(name).await
    }

    async fn delete_version(&self, name: &str) -> Result<()> {
        self.mem.delete_version(name).await?;
        self.del_raw(NS_APP_VERSION, name).await
    }

    async fn set_version(&self, name: &str, state: HashState) -> Result<()> {
        self.mem.set_version(name, state.clone()).await?;
        let json = serde_json::to_string(&state).map_err(store_err)?;
        self.put_raw(NS_APP_VERSION, name, &json).await
    }

    async fn put_mutation_macs(
        &self,
        name: &str,
        version: u64,
        mutations: &[AppStateMutationMAC],
    ) -> Result<()> {
        self.mem.put_mutation_macs(name, version, mutations).await?;
        for m in mutations {
            let k = format!("{name}|{}", b64_enc(&m.index_mac));
            let json = serde_json::to_string(m).map_err(store_err)?;
            self.put_raw(NS_MUT_MAC, &k, &json).await?;
        }
        Ok(())
    }

    async fn get_mutation_mac(&self, name: &str, index_mac: &[u8]) -> Result<Option<Vec<u8>>> {
        self.mem.get_mutation_mac(name, index_mac).await
    }

    async fn get_mutation_macs(
        &self,
        name: &str,
        index_macs: &[[u8; 32]],
    ) -> Result<HashMap<[u8; 32], Vec<u8>>> {
        self.mem.get_mutation_macs(name, index_macs).await
    }

    async fn delete_mutation_macs(&self, name: &str, index_macs: &[Vec<u8>]) -> Result<()> {
        self.mem.delete_mutation_macs(name, index_macs).await?;
        for idx in index_macs {
            let k = format!("{name}|{}", b64_enc(idx));
            self.del_raw(NS_MUT_MAC, &k).await?;
        }
        Ok(())
    }

    async fn commit_patch(
        &self,
        name: &str,
        state: HashState,
        removed_index_macs: &[Vec<u8>],
        added: &[AppStateMutationMAC],
    ) -> Result<()> {
        self.mem.commit_patch(name, state.clone(), removed_index_macs, added).await?;
        self.set_version(name, state).await?;
        self.delete_mutation_macs(name, removed_index_macs).await?;
        self.put_mutation_macs(name, 0, added).await
    }

    async fn clear_mutation_macs(&self, name: &str) -> Result<()> {
        self.mem.clear_mutation_macs(name).await?;
        self.del_prefix(NS_MUT_MAC, &format!("{name}|")).await
    }

    async fn get_latest_sync_key_id(&self) -> Result<Option<Vec<u8>>> {
        self.mem.get_latest_sync_key_id().await
    }

    async fn commit_snapshot_with_labels(
        &self,
        name: &str,
        state: HashState,
        mutation_macs: &[AppStateMutationMAC],
        label_commit: Option<LabelCommit<'_>>,
    ) -> Result<()> {
        self.mem
            .commit_snapshot_with_labels(name, state.clone(), mutation_macs, label_commit)
            .await?;
        self.set_version(name, state).await?;
        self.put_mutation_macs(name, 0, mutation_macs).await
    }

    async fn commit_patch_with_labels(
        &self,
        name: &str,
        state: HashState,
        removed_index_macs: &[Vec<u8>],
        added: &[AppStateMutationMAC],
        label_commit: Option<LabelCommit<'_>>,
    ) -> Result<()> {
        self.mem
            .commit_patch_with_labels(name, state.clone(), removed_index_macs, added, label_commit)
            .await?;
        self.set_version(name, state).await?;
        self.delete_mutation_macs(name, removed_index_macs).await?;
        self.put_mutation_macs(name, 0, added).await
    }

    async fn commit_app_state_with_directory(
        &self,
        name: &str,
        state: HashState,
        commit: AppStateCommit<'_>,
        label_commit: Option<LabelCommit<'_>>,
        directory: Option<Vec<u8>>,
    ) -> Result<()> {
        self.mem
            .commit_app_state_with_directory(name, state.clone(), commit, label_commit, directory)
            .await?;
        self.set_version(name, state).await
    }

    async fn read_chat_labels(&self) -> Result<ChatLabelsView> {
        self.mem.read_chat_labels().await
    }
}

#[async_trait]
impl ProtocolStore for TiDbWaBackend {
    async fn get_sender_key_devices(&self, group_jid: &str) -> Result<Vec<(String, bool)>> {
        self.mem.get_sender_key_devices(group_jid).await
    }

    async fn set_sender_key_status(&self, group_jid: &str, entries: &[(&str, bool)]) -> Result<()> {
        self.mem.set_sender_key_status(group_jid, entries).await
    }

    async fn clear_sender_key_devices(&self, group_jid: &str) -> Result<()> {
        self.mem.clear_sender_key_devices(group_jid).await
    }

    async fn delete_sender_key_device_rows(&self, device_jids: &[&str]) -> Result<()> {
        self.mem.delete_sender_key_device_rows(device_jids).await
    }

    async fn clear_all_sender_key_devices(&self) -> Result<()> {
        self.mem.clear_all_sender_key_devices().await
    }

    async fn get_lid_mapping(&self, lid: &str) -> Result<Option<LidPnMappingEntry>> {
        self.mem.get_lid_mapping(lid).await
    }

    async fn get_pn_mapping(&self, phone: &str) -> Result<Option<LidPnMappingEntry>> {
        self.mem.get_pn_mapping(phone).await
    }

    async fn put_lid_mapping(&self, entry: &LidPnMappingEntry) -> Result<()> {
        self.mem.put_lid_mapping(entry).await?;
        let json = serde_json::to_string(entry).map_err(store_err)?;
        self.put_raw(NS_LID_MAP, &entry.lid, &json).await
    }

    async fn get_all_lid_mappings(&self) -> Result<Vec<LidPnMappingEntry>> {
        self.mem.get_all_lid_mappings().await
    }

    async fn save_base_key(&self, address: &str, message_id: &str, base_key: &[u8]) -> Result<()> {
        self.mem.save_base_key(address, message_id, base_key).await?;
        self.put_raw(NS_BASE_KEY, &format!("{address}|{message_id}"), &b64_enc(base_key)).await
    }

    async fn has_same_base_key(
        &self,
        address: &str,
        message_id: &str,
        current_base_key: &[u8],
    ) -> Result<bool> {
        self.mem.has_same_base_key(address, message_id, current_base_key).await
    }

    async fn delete_base_key(&self, address: &str, message_id: &str) -> Result<()> {
        self.mem.delete_base_key(address, message_id).await?;
        self.del_raw(NS_BASE_KEY, &format!("{address}|{message_id}")).await
    }

    async fn update_device_list(&self, record: DeviceListRecord) -> Result<()> {
        let user = record.user.clone();
        let json = serde_json::to_string(&record).map_err(store_err)?;
        self.mem.update_device_list(record).await?;
        self.put_raw(NS_DEVICE_LIST, &user, &json).await
    }

    async fn get_devices(&self, user: &str) -> Result<Option<DeviceListRecord>> {
        self.mem.get_devices(user).await
    }

    async fn delete_devices(&self, user: &str) -> Result<()> {
        self.mem.delete_devices(user).await?;
        self.del_raw(NS_DEVICE_LIST, user).await
    }

    async fn update_device_list_with_account_type(
        &self,
        record: DeviceListRecord,
        update: DeviceAccountTypeUpdate,
    ) -> Result<()> {
        let user = record.user.clone();
        let json = serde_json::to_string(&record).map_err(store_err)?;
        self.mem.update_device_list_with_account_type(record, update).await?;
        self.put_raw(NS_DEVICE_LIST, &user, &json).await
    }

    async fn get_device_account_type(&self, user: &str) -> Result<Option<ADVEncryptionType>> {
        self.mem.get_device_account_type(user).await
    }

    async fn put_group_retirement_intent(&self, group_jid: &str, token: &[u8; 16]) -> Result<()> {
        self.mem.put_group_retirement_intent(group_jid, token).await
    }

    async fn group_retirement_intent(&self, group_jid: &str) -> Result<Option<[u8; 16]>> {
        self.mem.group_retirement_intent(group_jid).await
    }

    async fn clear_group_retirement_intent(
        &self,
        group_jid: &str,
        token: &[u8; 16],
    ) -> Result<bool> {
        self.mem.clear_group_retirement_intent(group_jid, token).await
    }

    async fn get_tc_token(&self, jid: &str) -> Result<Option<TcTokenEntry>> {
        self.mem.get_tc_token(jid).await
    }

    async fn put_tc_token(&self, jid: &str, entry: &TcTokenEntry) -> Result<()> {
        self.mem.put_tc_token(jid, entry).await?;
        let json = serde_json::to_string(entry).map_err(store_err)?;
        self.put_raw(NS_TC_TOKEN, jid, &json).await
    }

    async fn delete_tc_token(&self, jid: &str) -> Result<()> {
        self.mem.delete_tc_token(jid).await?;
        self.del_raw(NS_TC_TOKEN, jid).await
    }

    async fn get_all_tc_token_jids(&self) -> Result<Vec<String>> {
        self.mem.get_all_tc_token_jids().await
    }

    async fn delete_expired_tc_tokens(&self, token_cutoff: i64, sender_cutoff: i64) -> Result<u32> {
        self.mem.delete_expired_tc_tokens(token_cutoff, sender_cutoff).await
    }

    async fn touch_tc_token_sender_timestamp(&self, jid: &str, sender_timestamp: i64) -> Result<()> {
        self.mem.touch_tc_token_sender_timestamp(jid, sender_timestamp).await
    }

    async fn store_received_tc_token(
        &self,
        jid: &str,
        token: &[u8],
        token_timestamp: i64,
    ) -> Result<()> {
        self.mem.store_received_tc_token(jid, token, token_timestamp).await
    }

    async fn store_sent_message(
        &self,
        chat_jid: &str,
        message_id: &str,
        payload: &[u8],
    ) -> Result<()> {
        self.mem.store_sent_message(chat_jid, message_id, payload).await?;
        self.put_raw(NS_SENT_MSG, &format!("{chat_jid}|{message_id}"), &b64_enc(payload)).await
    }

    async fn take_sent_message(&self, chat_jid: &str, message_id: &str) -> Result<Option<Vec<u8>>> {
        let res = self.mem.take_sent_message(chat_jid, message_id).await?;
        let _ = self.del_raw(NS_SENT_MSG, &format!("{chat_jid}|{message_id}")).await;
        Ok(res)
    }

    async fn delete_expired_sent_messages(&self, cutoff_timestamp: i64) -> Result<u32> {
        self.mem.delete_expired_sent_messages(cutoff_timestamp).await
    }

    async fn read_pending_inbound_bounded(
        &self,
        key: PendingInboundKey<'_>,
        max_bytes: usize,
        lease: PendingInboundLease,
    ) -> Result<Option<PendingInboundRecord>> {
        self.mem.read_pending_inbound_bounded(key, max_bytes, lease).await
    }

    async fn read_pending_inbound_group_bounded(
        &self,
        key: PendingInboundKey<'_>,
        max_bytes: usize,
        lease: PendingInboundLease,
    ) -> Result<Option<(String, PendingInboundRecord)>> {
        self.mem.read_pending_inbound_group_bounded(key, max_bytes, lease).await
    }

    async fn replace_pending_inbound_if(
        &self,
        key: PendingInboundKey<'_>,
        expected: PendingInboundRevision,
        replacement: PendingInboundPayload,
        max_bytes: usize,
    ) -> Result<PendingInboundMutation> {
        self.mem.replace_pending_inbound_if(key, expected, replacement, max_bytes).await
    }

    async fn delete_pending_inbound_if(
        &self,
        key: PendingInboundKey<'_>,
        expected: PendingInboundRevision,
        max_bytes: usize,
        lease: PendingInboundLease,
    ) -> Result<PendingInboundMutation> {
        self.mem.delete_pending_inbound_if(key, expected, max_bytes, lease).await
    }
}

#[async_trait]
impl MsgSecretStore for TiDbWaBackend {
    async fn put_msg_secret(&self, chat: &str, sender: &str, msg_id: &str, secret: &[u8; 32]) -> Result<()> {
        self.mem.put_msg_secret(chat, sender, msg_id, secret).await?;
        let json = serde_json::json!({
            "chat": chat,
            "sender": sender,
            "msg_id": msg_id,
            "secret": b64_enc(secret),
        })
        .to_string();
        self.put_raw(NS_MSG_SECRET, &format!("{chat}|{sender}|{msg_id}"), &json).await
    }

    async fn put_msg_secrets(&self, entries: Vec<MsgSecretEntry>) -> Result<usize> {
        for e in &entries {
            let json = serde_json::json!({
                "chat": e.chat,
                "sender": e.sender,
                "msg_id": e.msg_id,
                "secret": b64_enc(&e.secret),
            })
            .to_string();
            let _ = self.put_raw(NS_MSG_SECRET, &format!("{}|{}|{}", e.chat, e.sender, e.msg_id), &json).await;
        }
        self.mem.put_msg_secrets(entries).await
    }

    async fn get_stored_msg_secret(
        &self,
        chat: &str,
        sender: &str,
        msg_id: &str,
    ) -> Result<Option<StoredMessageSecret>> {
        self.mem.get_stored_msg_secret(chat, sender, msg_id).await
    }

    async fn delete_expired_msg_secrets(&self, cutoff_timestamp: i64) -> Result<u32> {
        self.mem.delete_expired_msg_secrets(cutoff_timestamp).await
    }

    async fn get_wasa_active_root_with_secret(&self, bot_jid: &str) -> Result<Option<WasaHydratedRoot>> {
        self.mem.get_wasa_active_root_with_secret(bot_jid).await
    }

    async fn apply_wasa_root_update(
        &self,
        bot_jid: &str,
        update: &WasaRootUpdate,
        now: i64,
    ) -> Result<WasaApplyResult> {
        self.mem.apply_wasa_root_update(bot_jid, update, now).await
    }
}

#[async_trait]
impl DeviceStore for TiDbWaBackend {
    async fn save(&self, device: &Device) -> Result<()> {
        self.mem.save(device).await?;
        let json = serde_json::to_string(device).map_err(store_err)?;
        self.put_raw(NS_DEVICE, "primary", &json).await
    }

    async fn load(&self) -> Result<Option<Device>> {
        self.mem.load().await
    }

    async fn exists(&self) -> Result<bool> {
        self.mem.exists().await
    }

    async fn create(&self) -> Result<i32> {
        self.mem.create().await
    }
}
