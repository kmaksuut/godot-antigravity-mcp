@tool
extends RefCounted

## Lightweight EN/TR localization helper for Godot Live MCP.
## Supports "auto" (follows EditorInterface language), "en", and "tr".

const STRINGS := {
	"en": {
		"badge_tooltip": "Godot Live MCP WebSocket Bridge (Click for controls & live events)",
		"badge_disconnected": "0 MCP • Offline",
		"badge_disconnected_err": "0 MCP • Offline (%d Err)",
		"badge_connected": "%d MCP • WS Live",
		"badge_connected_ms": "%d MCP • %.1fms",
		"badge_connected_err": "%d MCP • %d Err",
		"badge_error": "Bridge Error",
		"badge_readonly": "RO",
		"state_connected": "CONNECTED (%d ACTIVE)",
		"state_warn": "CONNECTED • WARNING",
		"state_error": "SERVER ERROR",
		"state_offline": "WAITING FOR MCP",
		"tab_overview": "Overview",
		"tab_events": "Live Events",
		"tab_config": "Setup & Security",
		"lbl_ws": "WebSocket",
		"lbl_http": "HTTP Fallback",
		"lbl_listening": "Listening",
		"lbl_stopped": "Stopped",
		"lbl_disabled": "Disabled",
		"lbl_clients": "Connected MCP Clients",
		"lbl_none": "None",
		"lbl_stats": "RPC: %d  |  Pushed: %d  |  Errors: %d",
		"lbl_last_cmd": "Last Command",
		"lbl_runtime": "Runtime Bridge",
		"lbl_runtime_active": "Active (Game Running)",
		"lbl_runtime_idle": "Idle (Start Play to connect)",
		"lbl_port_err": "Port Error",
		"lbl_last_err": "Last Error",
		"lbl_recent_events": "Real-Time Event & Command Stream",
		"lbl_no_events": "No events recorded yet.",
		"btn_restart": "Restart Bridge",
		"btn_clear_err": "Clear Errors",
		"btn_rescan": "Rescan FS",
		"btn_push_context": "Push Context to AI",
		"btn_copy_config": "Copy JSON",
		"btn_auto_install": "Auto-Configure",
		"btn_regen_token": "Regenerate Token",
		"btn_clear_token": "Disable Token",
		"chk_allow_eval": "Allow Live GDScript Eval (editor.eval)",
		"chk_read_only": "Read-Only Safe Mode (block writes)",
		"chk_http_fallback": "Enable Legacy HTTP Fallback",
		"chk_runtime_bridge": "Auto-Enable Runtime Playtest Bridge",
		"lbl_ws_port": "WebSocket Port",
		"lbl_http_port": "HTTP Port",
		"lbl_language": "UI Language",
		"lbl_client_preset": "AI Client",
		"lbl_target_cfg": "Target: %s",
		"lbl_token": "Auth Token (Optional)",
		"lbl_token_empty": "None (localhost loopback only)",
		"lbl_quick_note": "Instant AI Note (pushes immediately over WS):",
		"placeholder_note": "e.g. Check selected node lighting or fix jump bug...",
		"btn_send_note": "Send",
		"toast_copied": "MCP config copied to clipboard!",
		"toast_installed": "Configured! Restart your AI client to connect.",
		"toast_install_fail": "Auto-configure failed: %s",
		"toast_pushed": "Live Editor context pushed to %d MCP client(s)!",
		"ev_ws_started": "WebSocket server listening on ws://%s:%d",
		"ev_ws_failed": "Failed to bind WebSocket port %d (err %d)",
		"ev_http_started": "HTTP fallback listening on http://%s:%d",
		"ev_http_failed": "Failed to bind HTTP port %d (err %d)",
		"ev_client_joined": "MCP connected via %s: %s (PID %s)",
		"ev_client_left": "MCP disconnected: %s (PID %s)",
		"ev_errors_cleared": "Error counters cleared",
		"ev_rescan": "ResourceFilesystem rescan triggered",
		"ev_context_pushed": "Manual context snapshot pushed to MCP clients",
		"ev_auth_rejected": "Rejected unauthorized connection (invalid token)",
		"ev_origin_rejected": "Blocked cross-origin browser request",
		"filter_all": "All",
		"filter_rpc": "RPC",
		"filter_push": "Push",
		"filter_err": "Errors",
	},
	"tr": {
		"badge_tooltip": "Godot Live MCP WebSocket Köprüsü (Kontrol ve canlı olaylar için tıklayın)",
		"badge_disconnected": "0 MCP • Bağlı Değil",
		"badge_disconnected_err": "0 MCP • Bağlı Değil (%d Hata)",
		"badge_connected": "%d MCP • WS Aktif",
		"badge_connected_ms": "%d MCP • %.1fms",
		"badge_connected_err": "%d MCP • %d Hata",
		"badge_error": "Köprü Hatası",
		"badge_readonly": "SALT OKUNUR",
		"state_connected": "BAĞLI (%d AKTİF)",
		"state_warn": "BAĞLI • UYARI",
		"state_error": "SUNUCU HATASI",
		"state_offline": "MCP BEKLENİYOR",
		"tab_overview": "Genel Bakış",
		"tab_events": "Canlı Olaylar",
		"tab_config": "Kurulum & Güvenlik",
		"lbl_ws": "WebSocket",
		"lbl_http": "HTTP Yedek",
		"lbl_listening": "Dinleniyor",
		"lbl_stopped": "Kapalı",
		"lbl_disabled": "Devre Dışı",
		"lbl_clients": "Bağlı MCP İstemcileri",
		"lbl_none": "Yok",
		"lbl_stats": "RPC: %d  |  Push: %d  |  Hata: %d",
		"lbl_last_cmd": "Son Komut",
		"lbl_runtime": "Oyun İçi Köprü",
		"lbl_runtime_active": "Aktif (Oyun Çalışıyor)",
		"lbl_runtime_idle": "Beklemede (Play başlatınca bağlanır)",
		"lbl_port_err": "Port Hatası",
		"lbl_last_err": "Son Hata",
		"lbl_recent_events": "Anlık Olay & Komut Akışı",
		"lbl_no_events": "Henüz kayıtlı olay yok.",
		"btn_restart": "Yeniden Başlat",
		"btn_clear_err": "Hataları Temizle",
		"btn_rescan": "Rescan",
		"btn_push_context": "Bağlamı AI'ya Gönder",
		"btn_copy_config": "JSON Kopyala",
		"btn_auto_install": "Otomatik Kur",
		"btn_regen_token": "Yeni Token Üret",
		"btn_clear_token": "Token Kapat",
		"chk_allow_eval": "Canlı GDScript Eval İzni (editor.eval)",
		"chk_read_only": "Salt Okunur Güvenli Mod (yazmayı engelle)",
		"chk_http_fallback": "Eski HTTP Yedek Portunu Aç",
		"chk_runtime_bridge": "Oyun İçi Playtest Köprüsünü Otomatik Aç",
		"lbl_ws_port": "WebSocket Port",
		"lbl_http_port": "HTTP Port",
		"lbl_language": "Arayüz Dili",
		"lbl_client_preset": "AI İstemcisi",
		"lbl_target_cfg": "Hedef: %s",
		"lbl_token": "Auth Token (Opsiyonel)",
		"lbl_token_empty": "Yok (yalnızca localhost)",
		"lbl_quick_note": "Anlık AI Notu (WS ile hemen itilir):",
		"placeholder_note": "Örn: Seçili node ışığını düzelt veya zıplama hatasına bak...",
		"btn_send_note": "Gönder",
		"toast_copied": "MCP yapılandırması panoya kopyalandı!",
		"toast_installed": "Kuruldu! Bağlanmak için AI istemcisini yeniden başlat.",
		"toast_install_fail": "Kurulum hatası: %s",
		"toast_pushed": "Canlı Editör bağlamı %d MCP istemcisine gönderildi!",
		"ev_ws_started": "WebSocket sunucusu ws://%s:%d üzerinde başlatıldı",
		"ev_ws_failed": "WebSocket port %d dinlenemedi (hata %d)",
		"ev_http_started": "HTTP yedek köprüsü http://%s:%d üzerinde başlatıldı",
		"ev_http_failed": "HTTP port %d dinlenemedi (hata %d)",
		"ev_client_joined": "MCP bağlandı (%s): %s (PID %s)",
		"ev_client_left": "MCP ayrıldı: %s (PID %s)",
		"ev_errors_cleared": "Hata sayacı temizlendi",
		"ev_rescan": "ResourceFilesystem yeniden tarandı",
		"ev_context_pushed": "Editör bağlamı MCP istemcilerine anlık iletildi",
		"ev_auth_rejected": "Yetkisiz bağlantı reddedildi (geçersiz token)",
		"ev_origin_rejected": "Tarayıcı kaynaklı (cross-origin) istek engellendi",
		"filter_all": "Tümü",
		"filter_rpc": "RPC",
		"filter_push": "Push",
		"filter_err": "Hata",
	},
}

var _lang_mode: String = "auto"


func set_language(mode: String) -> void:
	var m := mode.strip_edges().to_lower()
	if m in ["auto", "en", "tr"]:
		_lang_mode = m
	else:
		_lang_mode = "auto"


func get_active_language() -> String:
	if _lang_mode == "en" or _lang_mode == "tr":
		return _lang_mode
	var editor_lang := ""
	if Engine.is_editor_hint():
		editor_lang = EditorInterface.get_editor_language().to_lower()
	if editor_lang.begins_with("tr"):
		return "tr"
	return "en"


func t(key: String, args: Array = []) -> String:
	var lang := get_active_language()
	var table: Dictionary = STRINGS.get(lang, STRINGS["en"])
	var raw := String(table.get(key, STRINGS["en"].get(key, key)))
	if args.is_empty():
		return raw
	return raw % args
