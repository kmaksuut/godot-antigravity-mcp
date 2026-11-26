@tool
extends PanelContainer

## Animated Toolbar Status Pill + 3-Tab Control Popup (Overview, Live Events, Setup & Security)
## with bilingual EN/TR support, WebSocket RTT display, instant AI context push,
## 1-Click MCP Auto-Configure (safe .bak backup + JSON merge), and pixel-accurate
## HiDPI/multi-window first-click PopupPanel clamping.

const McpInstaller = preload("core/mcp_installer.gd")

signal restart_requested
signal clear_errors_requested
signal rescan_requested
signal push_context_requested(note: String)
signal settings_changed(patch: Dictionary)
signal regenerate_token_requested
signal clear_token_requested
signal auto_configure_requested(client_id: String)

const COLOR_GREEN_BG := Color(0.06, 0.22, 0.14, 0.94)
const COLOR_GREEN_BORDER := Color(0.18, 0.85, 0.48, 0.95)
const COLOR_GREEN_DOT := Color(0.24, 0.95, 0.56, 1.0)

const COLOR_WARN_BG := Color(0.24, 0.14, 0.06, 0.95)
const COLOR_WARN_BORDER := Color(0.98, 0.58, 0.18, 0.98)
const COLOR_WARN_DOT := Color(1.0, 0.62, 0.18, 1.0)

const COLOR_RED_BG := Color(0.26, 0.06, 0.08, 0.95)
const COLOR_RED_BORDER := Color(0.98, 0.26, 0.30, 0.98)
const COLOR_RED_DOT := Color(1.0, 0.30, 0.34, 1.0)

const COLOR_FLASH_RPC := Color(0.32, 0.82, 1.0, 1.0)
const COLOR_FLASH_PUSH := Color(0.70, 0.48, 1.0, 1.0)

const CLIENT_PRESETS := [
	{"id": "antigravity", "label": "Antigravity (Global MCP)"},
	{"id": "claude_desktop", "label": "Claude Desktop"},
	{"id": "cursor", "label": "Cursor"},
	{"id": "windsurf", "label": "Windsurf"},
	{"id": "vscode", "label": "VS Code (.vscode/mcp.json)"},
	{"id": "claude_code", "label": "Claude Code (CLI)"},
	{"id": "zed", "label": "Zed"},
]


class _PulseDot extends Control:
	var dot_color: Color = Color(1.0, 0.30, 0.34, 1.0)
	var flash_color: Color = Color(0.32, 0.82, 1.0, 1.0)
	var phase: float = 0.0
	var flash_amount: float = 0.0
	var is_alert: bool = false

	func _init() -> void:
		custom_minimum_size = Vector2(16, 16)
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _draw() -> void:
		var center := size * 0.5
		var pulse := 0.5 + 0.5 * sin(phase)
		var ring_radius := 4.8 + pulse * (3.6 if is_alert else 2.8) + flash_amount * 2.5
		var ring_alpha := (0.48 - pulse * 0.32) if is_alert else (0.38 - pulse * 0.24)
		var base_col := dot_color.lerp(flash_color, flash_amount * 0.75)

		draw_arc(center, ring_radius, 0.0, TAU, 24, Color(base_col.r, base_col.g, base_col.b, clampf(ring_alpha + flash_amount * 0.35, 0.08, 0.85)), 1.8, true)
		draw_circle(center, 4.2 + flash_amount * 0.9, base_col)
		draw_circle(center + Vector2(-1.2, -1.2), 1.3, Color(1.0, 1.0, 1.0, 0.65))


var _i18n: RefCounted = null
var _brand_title: String = "Godot Live MCP v3.0.0"
var _addon_dir: String = "res://addons/godot_live_mcp"

var _style: StyleBoxFlat
var _dot: _PulseDot
var _label: Label
var _chevron: Label

var _popup: PopupPanel
var _popup_header_label: Label
var _popup_state_label: Label
var _tabs: TabContainer
var _diag_label: RichTextLabel
var _note_input: LineEdit
var _send_note_btn: Button
var _push_ctx_btn: Button
var _restart_btn: Button
var _clear_btn: Button
var _rescan_btn: Button
var _toast_label: Label
var _note_title: Label

# Events tab
var _event_filter_opt: OptionButton
var _events_label: RichTextLabel
var _event_filter_mode: String = "all"

# Setup & Security tab
var _client_preset_opt: OptionButton
var _target_path_label: Label
var _auto_install_btn: Button
var _copy_cfg_btn: Button
var _chk_eval: CheckBox
var _chk_readonly: CheckBox
var _chk_http: CheckBox
var _chk_runtime: CheckBox
var _ws_port_spin: SpinBox
var _http_port_spin: SpinBox
var _lang_opt: OptionButton
var _token_display: LineEdit
var _regen_tok_btn: Button
var _clear_tok_btn: Button
var _lbl_client_preset: Label
var _lbl_ws_port: Label
var _lbl_http_port: Label
var _lbl_language: Label
var _lbl_token: Label

var _syncing_ui: bool = false
var _state_mode: String = "disconnected"
var _phase: float = 0.0
var _flash: float = 0.0
var _flash_color: Color = COLOR_FLASH_RPC
var _toast_timer: float = 0.0
var _last_state: Dictionary = {}


func _init() -> void:
	name = "GodotLiveMCPBadge"
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	mouse_filter = Control.MOUSE_FILTER_STOP
	size_flags_vertical = Control.SIZE_SHRINK_CENTER

	_style = StyleBoxFlat.new()
	_style.bg_color = COLOR_RED_BG
	_style.border_color = COLOR_RED_BORDER
	_style.set_border_width_all(1)
	_style.set_corner_radius_all(12)
	_style.content_margin_left = 10
	_style.content_margin_right = 10
	_style.content_margin_top = 3
	_style.content_margin_bottom = 3
	add_theme_stylebox_override("panel", _style)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 6)
	hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(hbox)

	_dot = _PulseDot.new()
	_dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	hbox.add_child(_dot)

	_label = Label.new()
	_label.text = "0 MCP • Offline"
	_label.add_theme_font_size_override("font_size", 12)
	_label.add_theme_color_override("font_color", Color(0.95, 0.97, 0.99, 1.0))
	_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(_label)

	_chevron = Label.new()
	_chevron.text = "▾"
	_chevron.add_theme_font_size_override("font_size", 11)
	_chevron.add_theme_color_override("font_color", Color(0.80, 0.85, 0.92, 0.85))
	_chevron.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(_chevron)

	_build_popup()


func configure(i18n_ref: RefCounted, brand_title: String, addon_dir: String = "res://addons/godot_live_mcp") -> void:
	_i18n = i18n_ref
	_brand_title = brand_title
	if not addon_dir.is_empty():
		_addon_dir = addon_dir
	_apply_locale()
	_update_target_path_preview()


func _t(key: String, args: Array = []) -> String:
	if _i18n != null:
		return String(_i18n.call("t", key, args))
	return key


func _build_popup() -> void:
	_popup = PopupPanel.new()
	_popup.name = "GodotLiveMCPPopup"
	# CRITICAL: Disable wrap_controls so PopupPanel NEVER inflates past screen bounds
	# on first click before RichTextLabel/TabContainer compute wrapped text widths.
	_popup.wrap_controls = false
	_popup.unresizable = true
	var pop_style := StyleBoxFlat.new()
	pop_style.bg_color = Color(0.10, 0.12, 0.16, 0.98)
	pop_style.border_color = Color(0.28, 0.36, 0.50, 0.95)
	pop_style.set_border_width_all(1)
	pop_style.set_corner_radius_all(10)
	pop_style.set_content_margin_all(12)
	_popup.add_theme_stylebox_override("panel", pop_style)
	add_child(_popup)

	var root_vbox := VBoxContainer.new()
	root_vbox.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	root_vbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root_vbox.clip_contents = true
	root_vbox.add_theme_constant_override("separation", 8)
	_popup.add_child(root_vbox)

	# Header
	var header_hbox := HBoxContainer.new()
	root_vbox.add_child(header_hbox)

	_popup_header_label = Label.new()
	_popup_header_label.text = _brand_title
	_popup_header_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_popup_header_label.clip_text = true
	_popup_header_label.add_theme_font_size_override("font_size", 14)
	_popup_header_label.add_theme_color_override("font_color", Color(0.94, 0.97, 1.0, 1.0))
	header_hbox.add_child(_popup_header_label)

	_popup_state_label = Label.new()
	_popup_state_label.text = "WAITING FOR MCP"
	_popup_state_label.add_theme_font_size_override("font_size", 11)
	_popup_state_label.add_theme_color_override("font_color", COLOR_RED_DOT)
	header_hbox.add_child(_popup_state_label)

	# Tabs
	_tabs = TabContainer.new()
	_tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.clip_contents = true
	root_vbox.add_child(_tabs)

	# --- TAB 1: Overview ---
	var ov_box := VBoxContainer.new()
	ov_box.name = "Overview"
	ov_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ov_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	ov_box.add_theme_constant_override("separation", 8)
	_tabs.add_child(ov_box)

	_diag_label = RichTextLabel.new()
	_diag_label.bbcode_enabled = true
	_diag_label.fit_content = false
	_diag_label.scroll_active = true
	_diag_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_diag_label.selection_enabled = true
	_diag_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_diag_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_diag_label.custom_minimum_size = Vector2(0, 124)
	_diag_label.add_theme_font_size_override("normal_font_size", 12)
	ov_box.add_child(_diag_label)

	ov_box.add_child(HSeparator.new())

	_note_title = Label.new()
	_note_title.add_theme_font_size_override("font_size", 11)
	_note_title.add_theme_color_override("font_color", Color(0.72, 0.82, 0.96, 1.0))
	ov_box.add_child(_note_title)

	var note_row := HBoxContainer.new()
	note_row.add_theme_constant_override("separation", 6)
	ov_box.add_child(note_row)

	_note_input = LineEdit.new()
	_note_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_note_input.text_submitted.connect(_on_send_note)
	note_row.add_child(_note_input)

	_send_note_btn = Button.new()
	_send_note_btn.pressed.connect(func() -> void: _on_send_note(_note_input.text))
	note_row.add_child(_send_note_btn)

	_push_ctx_btn = Button.new()
	_push_ctx_btn.pressed.connect(func() -> void: _on_send_note(""))
	ov_box.add_child(_push_ctx_btn)

	var btn_hbox := HBoxContainer.new()
	btn_hbox.add_theme_constant_override("separation", 6)
	ov_box.add_child(btn_hbox)

	_restart_btn = Button.new()
	_restart_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_restart_btn.pressed.connect(func() -> void: restart_requested.emit())
	btn_hbox.add_child(_restart_btn)

	_clear_btn = Button.new()
	_clear_btn.pressed.connect(func() -> void: clear_errors_requested.emit())
	btn_hbox.add_child(_clear_btn)

	_rescan_btn = Button.new()
	_rescan_btn.pressed.connect(func() -> void: rescan_requested.emit())
	btn_hbox.add_child(_rescan_btn)

	# --- TAB 2: Live Events ---
	var ev_box := VBoxContainer.new()
	ev_box.name = "Live Events"
	ev_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ev_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	ev_box.add_theme_constant_override("separation", 6)
	_tabs.add_child(ev_box)

	var ev_top := HBoxContainer.new()
	ev_box.add_child(ev_top)

	_event_filter_opt = OptionButton.new()
	_event_filter_opt.add_item("All", 0)
	_event_filter_opt.add_item("RPC", 1)
	_event_filter_opt.add_item("Push", 2)
	_event_filter_opt.add_item("Errors", 3)
	_event_filter_opt.item_selected.connect(_on_event_filter_selected)
	ev_top.add_child(_event_filter_opt)

	_events_label = RichTextLabel.new()
	_events_label.bbcode_enabled = true
	_events_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_events_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_events_label.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_events_label.selection_enabled = true
	_events_label.scroll_following = false
	_events_label.add_theme_font_size_override("normal_font_size", 11)
	ev_box.add_child(_events_label)

	# --- TAB 3: Setup & Security ---
	var cfg_scroll := ScrollContainer.new()
	cfg_scroll.name = "Setup & Security"
	cfg_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cfg_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cfg_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_tabs.add_child(cfg_scroll)

	var cfg_box := VBoxContainer.new()
	cfg_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cfg_box.add_theme_constant_override("separation", 6)
	cfg_scroll.add_child(cfg_box)

	# 1-Click Auto-Configure + Copy MCP JSON
	var preset_row := HBoxContainer.new()
	preset_row.add_theme_constant_override("separation", 6)
	cfg_box.add_child(preset_row)

	_lbl_client_preset = Label.new()
	preset_row.add_child(_lbl_client_preset)

	_client_preset_opt = OptionButton.new()
	_client_preset_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_client_preset_opt.clip_text = true
	for i in range(CLIENT_PRESETS.size()):
		_client_preset_opt.add_item(String(CLIENT_PRESETS[i]["label"]), i)
	_client_preset_opt.item_selected.connect(func(_idx: int) -> void: _update_target_path_preview())
	preset_row.add_child(_client_preset_opt)

	var action_row := HBoxContainer.new()
	action_row.add_theme_constant_override("separation", 6)
	cfg_box.add_child(action_row)

	_auto_install_btn = Button.new()
	_auto_install_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_auto_install_btn.pressed.connect(_on_auto_configure_mcp)
	action_row.add_child(_auto_install_btn)

	_copy_cfg_btn = Button.new()
	_copy_cfg_btn.pressed.connect(_on_copy_mcp_config)
	action_row.add_child(_copy_cfg_btn)

	_target_path_label = Label.new()
	_target_path_label.clip_text = true
	_target_path_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_target_path_label.add_theme_font_size_override("font_size", 10)
	_target_path_label.add_theme_color_override("font_color", Color(0.62, 0.72, 0.86, 0.95))
	cfg_box.add_child(_target_path_label)

	cfg_box.add_child(HSeparator.new())

	# Security & feature checkboxes
	_chk_eval = CheckBox.new()
	_chk_eval.toggled.connect(func(v: bool) -> void: _emit_setting("allow_eval", v))
	cfg_box.add_child(_chk_eval)

	_chk_readonly = CheckBox.new()
	_chk_readonly.toggled.connect(func(v: bool) -> void: _emit_setting("read_only", v))
	cfg_box.add_child(_chk_readonly)

	_chk_http = CheckBox.new()
	_chk_http.toggled.connect(func(v: bool) -> void: _emit_setting("http_enabled", v))
	cfg_box.add_child(_chk_http)

	_chk_runtime = CheckBox.new()
	_chk_runtime.toggled.connect(func(v: bool) -> void: _emit_setting("runtime_bridge_enabled", v))
	cfg_box.add_child(_chk_runtime)

	# Ports & Language
	var ports_row := HBoxContainer.new()
	ports_row.add_theme_constant_override("separation", 8)
	cfg_box.add_child(ports_row)

	_lbl_ws_port = Label.new()
	ports_row.add_child(_lbl_ws_port)
	_ws_port_spin = SpinBox.new()
	_ws_port_spin.min_value = 1024
	_ws_port_spin.max_value = 65535
	_ws_port_spin.value = 6572
	_ws_port_spin.value_changed.connect(func(v: float) -> void: _emit_setting("ws_port", int(v)))
	ports_row.add_child(_ws_port_spin)

	_lbl_http_port = Label.new()
	ports_row.add_child(_lbl_http_port)
	_http_port_spin = SpinBox.new()
	_http_port_spin.min_value = 1024
	_http_port_spin.max_value = 65535
	_http_port_spin.value = 6571
	_http_port_spin.value_changed.connect(func(v: float) -> void: _emit_setting("http_port", int(v)))
	ports_row.add_child(_http_port_spin)

	var lang_row := HBoxContainer.new()
	lang_row.add_theme_constant_override("separation", 8)
	cfg_box.add_child(lang_row)

	_lbl_language = Label.new()
	lang_row.add_child(_lbl_language)
	_lang_opt = OptionButton.new()
	_lang_opt.add_item("Auto", 0)
	_lang_opt.add_item("English", 1)
	_lang_opt.add_item("Türkçe", 2)
	_lang_opt.item_selected.connect(_on_language_selected)
	lang_row.add_child(_lang_opt)

	# Auth Token
	_lbl_token = Label.new()
	cfg_box.add_child(_lbl_token)

	var tok_row := HBoxContainer.new()
	tok_row.add_theme_constant_override("separation", 6)
	cfg_box.add_child(tok_row)

	_token_display = LineEdit.new()
	_token_display.editable = false
	_token_display.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tok_row.add_child(_token_display)

	_regen_tok_btn = Button.new()
	_regen_tok_btn.pressed.connect(func() -> void: regenerate_token_requested.emit())
	tok_row.add_child(_regen_tok_btn)

	_clear_tok_btn = Button.new()
	_clear_tok_btn.pressed.connect(func() -> void: clear_token_requested.emit())
	tok_row.add_child(_clear_tok_btn)

	# Toast banner at bottom
	_toast_label = Label.new()
	_toast_label.visible = false
	_toast_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_toast_label.add_theme_font_size_override("font_size", 11)
	_toast_label.add_theme_color_override("font_color", COLOR_GREEN_DOT)
	root_vbox.add_child(_toast_label)


func _selected_client_id() -> String:
	var idx := clampi(_client_preset_opt.selected, 0, CLIENT_PRESETS.size() - 1)
	return String(CLIENT_PRESETS[idx]["id"])


func _update_target_path_preview() -> void:
	if _target_path_label == null:
		return
	var cid := _selected_client_id()
	if cid == "claude_code":
		_target_path_label.text = _t("lbl_target_cfg", ["CLI -> clipboard (claude mcp add)"])
	else:
		_target_path_label.text = _t("lbl_target_cfg", [McpInstaller.get_client_config_path(cid)])


func _apply_locale() -> void:
	tooltip_text = _t("badge_tooltip")
	_popup_header_label.text = _brand_title
	_tabs.set_tab_title(0, _t("tab_overview"))
	_tabs.set_tab_title(1, _t("tab_events"))
	_tabs.set_tab_title(2, _t("tab_config"))
	_note_title.text = _t("lbl_quick_note")
	_note_input.placeholder_text = _t("placeholder_note")
	_send_note_btn.text = _t("btn_send_note")
	_push_ctx_btn.text = _t("btn_push_context")
	_restart_btn.text = _t("btn_restart")
	_clear_btn.text = _t("btn_clear_err")
	_rescan_btn.text = _t("btn_rescan")
	_event_filter_opt.set_item_text(0, _t("filter_all"))
	_event_filter_opt.set_item_text(1, _t("filter_rpc"))
	_event_filter_opt.set_item_text(2, _t("filter_push"))
	_event_filter_opt.set_item_text(3, _t("filter_err"))
	_lbl_client_preset.text = _t("lbl_client_preset")
	_auto_install_btn.text = _t("btn_auto_install")
	_copy_cfg_btn.text = _t("btn_copy_config")
	_chk_eval.text = _t("chk_allow_eval")
	_chk_readonly.text = _t("chk_read_only")
	_chk_http.text = _t("chk_http_fallback")
	_chk_runtime.text = _t("chk_runtime_bridge")
	_lbl_ws_port.text = _t("lbl_ws_port")
	_lbl_http_port.text = _t("lbl_http_port")
	_lbl_language.text = _t("lbl_language")
	_lbl_token.text = _t("lbl_token")
	_regen_tok_btn.text = _t("btn_regen_token")
	_clear_tok_btn.text = _t("btn_clear_token")
	_update_target_path_preview()


func _emit_setting(key: String, val: Variant) -> void:
	if _syncing_ui:
		return
	settings_changed.emit({key: val})


func _on_language_selected(index: int) -> void:
	if _syncing_ui:
		return
	var code := "auto"
	if index == 1:
		code = "en"
	elif index == 2:
		code = "tr"
	settings_changed.emit({"language": code})


func _on_event_filter_selected(index: int) -> void:
	match index:
		1: _event_filter_mode = "rpc"
		2: _event_filter_mode = "push"
		3: _event_filter_mode = "error"
		_: _event_filter_mode = "all"
	_refresh_events_tab()


func _on_send_note(text: String) -> void:
	push_context_requested.emit(text.strip_edges())
	_note_input.clear()
	var active := int(_last_state.get("active_count", 0))
	_show_toast(_t("toast_pushed", [active]), false)


func _on_copy_mcp_config() -> void:
	var cfg: Dictionary = _last_state.get("settings", {})
	var snippet := McpInstaller.build_snippet(_selected_client_id(), _addon_dir, cfg)
	DisplayServer.clipboard_set(snippet)
	_show_toast(_t("toast_copied"), false)


func _on_auto_configure_mcp() -> void:
	auto_configure_requested.emit(_selected_client_id())


func show_toast(msg: String, is_err: bool = false) -> void:
	_show_toast(msg, is_err)


func _show_toast(msg: String, is_err: bool = false) -> void:
	_toast_label.text = msg
	_toast_label.add_theme_color_override("font_color", COLOR_RED_DOT if is_err else COLOR_GREEN_DOT)
	_toast_label.visible = true
	_toast_timer = 4.5


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			if _popup.visible:
				_popup.hide()
			else:
				_open_popup()
			accept_event()


func _compute_clamped_popup_rect() -> Rect2i:
	var ui_scale := EditorInterface.get_editor_scale() if Engine.is_editor_hint() else 1.0
	var pop_w := int(round(532.0 * ui_scale))
	var pop_h := int(round(472.0 * ui_scale))
	var margin := int(round(12.0 * ui_scale))
	var gap := int(round(6.0 * ui_scale))

	var win := get_window()
	var embedded := win.is_embedding_subwindows() if win != null else false
	var bounds: Rect2i
	var badge_x: int
	var badge_y: int
	var badge_w := int(round(size.x))
	var badge_h := int(round(size.y))

	if embedded:
		var vp_sz := get_viewport_rect().size
		bounds = Rect2i(Vector2i.ZERO, Vector2i(int(round(vp_sz.x)), int(round(vp_sz.y))))
		var gr := get_global_rect()
		badge_x = int(round(gr.position.x))
		badge_y = int(round(gr.position.y))
	else:
		var scr_idx := win.current_screen if win != null else DisplayServer.get_primary_screen()
		bounds = DisplayServer.screen_get_usable_rect(scr_idx)
		var sp := get_screen_position()
		badge_x = int(round(sp.x))
		badge_y = int(round(sp.y))

	pop_w = mini(pop_w, maxi(320, bounds.size.x - margin * 2))
	pop_h = mini(pop_h, maxi(300, bounds.size.y - margin * 2))

	# Right-align popup with the badge (prevents overflowing right edge of monitor)
	var pos_x := badge_x + badge_w - pop_w
	var pos_y := badge_y + badge_h + gap

	var min_x := bounds.position.x + margin
	var max_x := maxi(min_x, bounds.position.x + bounds.size.x - pop_w - margin)
	pos_x = clampi(pos_x, min_x, max_x)

	var min_y := bounds.position.y + margin
	var max_y := maxi(min_y, bounds.position.y + bounds.size.y - pop_h - margin)
	if pos_y > max_y:
		pos_y = badge_y - pop_h - gap
	pos_y = clampi(pos_y, min_y, max_y)

	return Rect2i(Vector2i(pos_x, pos_y), Vector2i(pop_w, pop_h))


func _enforce_popup_rect(rect: Rect2i) -> void:
	if _popup != null and _popup.visible:
		_popup.size = rect.size
		_popup.position = rect.position


func _open_popup() -> void:
	_apply_locale()
	_refresh_popup_contents()
	var rect := _compute_clamped_popup_rect()
	_popup.wrap_controls = false
	_popup.min_size = rect.size
	_popup.max_size = rect.size
	_popup.size = rect.size
	_popup.position = rect.position
	_popup.popup(rect)
	_enforce_popup_rect.call_deferred(rect)


func _process(delta: float) -> void:
	var speed := 5.2 if (_state_mode == "disconnected" or _state_mode == "error") else 2.6
	_phase = fmod(_phase + delta * speed, TAU)
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta * 2.8)
	if _toast_timer > 0.0:
		_toast_timer = maxf(0.0, _toast_timer - delta)
		if _toast_timer <= 0.0:
			_toast_label.visible = false

	var target_bg := COLOR_RED_BG
	var target_border := COLOR_RED_BORDER
	var target_dot := COLOR_RED_DOT
	var pulse := 0.5 + 0.5 * sin(_phase)

	match _state_mode:
		"connected":
			target_bg = COLOR_GREEN_BG
			target_border = COLOR_GREEN_BORDER.lerp(Color(0.42, 1.0, 0.68, 1.0), pulse * 0.35)
			target_dot = COLOR_GREEN_DOT
		"connected_with_error":
			target_bg = COLOR_WARN_BG
			target_border = COLOR_WARN_BORDER.lerp(COLOR_RED_BORDER, pulse * 0.45)
			target_dot = COLOR_WARN_DOT
		"error":
			target_bg = Color(0.32, 0.05, 0.07, 0.98)
			target_border = COLOR_RED_BORDER.lerp(Color(1.0, 0.55, 0.55, 1.0), pulse * 0.6)
			target_dot = COLOR_RED_DOT
		_:
			target_bg = COLOR_RED_BG
			target_border = COLOR_RED_BORDER.lerp(Color(1.0, 0.45, 0.45, 1.0), pulse * 0.45)
			target_dot = COLOR_RED_DOT

	if _flash > 0.0:
		target_border = target_border.lerp(_flash_color, _flash * 0.8)
		target_bg = target_bg.lerp(Color(_flash_color.r * 0.35, _flash_color.g * 0.35, _flash_color.b * 0.35, 0.95), _flash * 0.5)

	_style.bg_color = _style.bg_color.lerp(target_bg, minf(1.0, delta * 10.0))
	_style.border_color = _style.border_color.lerp(target_border, minf(1.0, delta * 10.0))

	_dot.dot_color = target_dot
	_dot.flash_color = _flash_color
	_dot.phase = _phase
	_dot.flash_amount = _flash
	_dot.is_alert = (_state_mode != "connected")
	_dot.queue_redraw()


func trigger_activity_pulse(kind: String = "rpc") -> void:
	_flash = 1.0
	match kind:
		"error": _flash_color = COLOR_RED_DOT
		"push": _flash_color = COLOR_FLASH_PUSH
		_: _flash_color = COLOR_FLASH_RPC


func update_state(state: Dictionary) -> void:
	_last_state = state.duplicate(true)
	_apply_locale()

	var ws_listening := bool(state.get("ws_listening", false))
	var active_count := int(state.get("active_count", 0))
	var error_count := int(state.get("error_count", 0))
	var listen_error := String(state.get("listen_error", ""))
	var rtt_ms := float(state.get("last_rtt_ms", 0.0))
	var cfg: Dictionary = state.get("settings", {})
	var is_ro := bool(cfg.get("read_only", false))
	var ro_suffix := (" [%s]" % _t("badge_readonly")) if is_ro else ""

	if not ws_listening or not listen_error.is_empty():
		_state_mode = "error"
		_label.text = _t("badge_error")
		_label.add_theme_color_override("font_color", Color(1.0, 0.85, 0.85, 1.0))
	elif active_count > 0:
		if error_count > 0:
			_state_mode = "connected_with_error"
			_label.text = _t("badge_connected_err", [active_count, error_count]) + ro_suffix
			_label.add_theme_color_override("font_color", Color(1.0, 0.92, 0.78, 1.0))
		else:
			_state_mode = "connected"
			if rtt_ms > 0.01:
				_label.text = _t("badge_connected_ms", [active_count, rtt_ms]) + ro_suffix
			else:
				_label.text = _t("badge_connected", [active_count]) + ro_suffix
			_label.add_theme_color_override("font_color", Color(0.90, 1.0, 0.94, 1.0))
	else:
		_state_mode = "disconnected"
		if error_count > 0:
			_label.text = _t("badge_disconnected_err", [error_count]) + ro_suffix
		else:
			_label.text = _t("badge_disconnected") + ro_suffix
		_label.add_theme_color_override("font_color", Color(1.0, 0.84, 0.85, 1.0))

	if _popup.visible:
		_refresh_popup_contents()


func _refresh_popup_contents() -> void:
	var ws_listening := bool(_last_state.get("ws_listening", false))
	var http_listening := bool(_last_state.get("http_listening", false))
	var ws_port := int(_last_state.get("ws_port", 6572))
	var http_port := int(_last_state.get("http_port", 6571))
	var active_count := int(_last_state.get("active_count", 0))
	var error_count := int(_last_state.get("error_count", 0))
	var total_requests := int(_last_state.get("total_requests", 0))
	var pushed_count := int(_last_state.get("pushed_count", 0))
	var last_command := String(_last_state.get("last_command", "-"))
	var last_error := String(_last_state.get("last_error", ""))
	var listen_error := String(_last_state.get("listen_error", ""))
	var runtime_active := bool(_last_state.get("runtime_active", false))
	var clients: Array = _last_state.get("clients", [])
	var cfg: Dictionary = _last_state.get("settings", {})

	match _state_mode:
		"connected":
			_popup_state_label.text = _t("state_connected", [active_count])
			_popup_state_label.add_theme_color_override("font_color", COLOR_GREEN_DOT)
		"connected_with_error":
			_popup_state_label.text = _t("state_warn")
			_popup_state_label.add_theme_color_override("font_color", COLOR_WARN_DOT)
		"error":
			_popup_state_label.text = _t("state_error")
			_popup_state_label.add_theme_color_override("font_color", COLOR_RED_DOT)
		_:
			_popup_state_label.text = _t("state_offline")
			_popup_state_label.add_theme_color_override("font_color", COLOR_RED_DOT)

	var client_summary := _t("lbl_none")
	if not clients.is_empty():
		var parts: Array[String] = []
		for c in clients:
			if c is Dictionary:
				var tr_tag := String(c.get("transport", "ws")).to_upper()
				var rtt := float(c.get("rtt_ms", 0.0))
				var rtt_str := (", %.1fms" % rtt) if rtt > 0.01 else ""
				parts.append("[%s] %s (PID %s%s)" % [tr_tag, str(c.get("client", "mcp")), str(c.get("pid", "?")), rtt_str])
		client_summary = ", ".join(parts)

	var http_status_txt := _t("lbl_disabled")
	var http_color := "#94a3b8"
	if bool(cfg.get("http_enabled", true)):
		http_status_txt = _t("lbl_listening") if http_listening else _t("lbl_stopped")
		http_color = "#4ade80" if http_listening else "#f87171"

	var diag_lines: Array[String] = [
		"[b]%s:[/b] [color=%s]%s[/color] (ws://127.0.0.1:%d)" % [
			_t("lbl_ws"), "#4ade80" if ws_listening else "#f87171",
			_t("lbl_listening") if ws_listening else _t("lbl_stopped"), ws_port,
		],
		"[b]%s:[/b] [color=%s]%s[/color] (http://127.0.0.1:%d)" % [
			_t("lbl_http"), http_color, http_status_txt, http_port,
		],
		"[b]%s:[/b] [color=%s]%s[/color]" % [
			_t("lbl_runtime"),
			"#38bdf8" if runtime_active else "#94a3b8",
			_t("lbl_runtime_active") if runtime_active else _t("lbl_runtime_idle"),
		],
		"[b]%s:[/b] %s" % [_t("lbl_clients"), client_summary],
		"[b]%s[/b]" % _t("lbl_stats", [total_requests, pushed_count, error_count]),
		"[b]%s:[/b] [code]%s[/code]" % [_t("lbl_last_cmd"), last_command],
	]
	if not listen_error.is_empty():
		diag_lines.append("[b][color=#f87171]%s:[/color][/b] %s" % [_t("lbl_port_err"), listen_error])
	elif not last_error.is_empty():
		diag_lines.append("[b][color=#fb923c]%s:[/color][/b] %s" % [_t("lbl_last_err"), last_error])
	_diag_label.text = "\n".join(diag_lines)

	_refresh_events_tab()

	_syncing_ui = true
	_chk_eval.button_pressed = bool(cfg.get("allow_eval", true))
	_chk_readonly.button_pressed = bool(cfg.get("read_only", false))
	_chk_http.button_pressed = bool(cfg.get("http_enabled", true))
	_chk_runtime.button_pressed = bool(cfg.get("runtime_bridge_enabled", true))
	_ws_port_spin.value = ws_port
	_http_port_spin.value = http_port
	var lang := String(cfg.get("language", "auto"))
	_lang_opt.select(1 if lang == "en" else (2 if lang == "tr" else 0))
	var tok := String(cfg.get("auth_token", ""))
	_token_display.text = tok if not tok.is_empty() else _t("lbl_token_empty")
	_syncing_ui = false
	_update_target_path_preview()


func _refresh_events_tab() -> void:
	var events: Array = _last_state.get("events", [])
	if events.is_empty():
		_events_label.text = "[color=#94a3b8]%s[/color]" % _t("lbl_no_events")
		return
	var lines: Array[String] = []
	for i in range(events.size() - 1, -1, -1):
		var ev: Variant = events[i]
		if not (ev is Dictionary):
			continue
		var level := String(ev.get("level", "info"))
		if _event_filter_mode == "error" and level != "error":
			continue
		if _event_filter_mode == "push" and level != "push":
			continue
		if _event_filter_mode == "rpc" and level != "ok":
			continue
		var col := "#94a3b8"
		match level:
			"error": col = "#f87171"
			"ok": col = "#4ade80"
			"push": col = "#c084fc"
			"warn": col = "#fbbf24"
		lines.append("[color=#64748b]%s[/color] [color=%s]%s[/color]" % [
			String(ev.get("time", "")), col, String(ev.get("message", "")),
		])
	_events_label.text = "\n".join(lines) if not lines.is_empty() else "[color=#94a3b8]%s[/color]" % _t("lbl_no_events")
