extends Node
## Global game state: input map, restoration map, save data, settings.

signal restoration_changed
signal hint_requested(text: String, duration: float)
signal paused_changed(paused: bool)

const LEVEL_WIDTH := 12000.0
const MAP_RES := 1024
const SAVE_PATH := "user://save.cfg"

var restore_image: Image
var restore_texture: ImageTexture
var _waves: Array[Dictionary] = []
var _map_dirty := false

## Runtime references set by the level.
var wrench: Node2D
var wisp: Node2D
var camera: Camera2D
var level: Node2D

var is_touch := false
var has_gear := false
var flags := {}            # puzzle flags reached this run
var checkpoint := Vector2.ZERO
var settings := {"music": 0.8, "sfx": 0.9, "fullscreen": false}
var input_locked := false  # true during cinematics


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	is_touch = OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios")
	_setup_input()
	restore_image = Image.create(MAP_RES, 1, false, Image.FORMAT_R8)
	restore_image.fill(Color(0, 0, 0))
	restore_texture = ImageTexture.create_from_image(restore_image)
	RenderingServer.global_shader_parameter_set("restore_map", restore_texture)
	RenderingServer.global_shader_parameter_set("level_width", LEVEL_WIDTH)
	load_settings()


# ---------------------------------------------------------------- input

func _setup_input() -> void:
	var keys := {
		"move_left": [KEY_A, KEY_LEFT],
		"move_right": [KEY_D, KEY_RIGHT],
		"jump": [KEY_SPACE, KEY_W, KEY_UP],
		"interact": [KEY_E, KEY_F, KEY_ENTER],
		"wisp_recall": [KEY_Q, KEY_R],
		"pause": [KEY_ESCAPE, KEY_P],
	}
	var pads := {
		"jump": [JOY_BUTTON_A],
		"interact": [JOY_BUTTON_X],
		"wisp_recall": [JOY_BUTTON_Y],
		"pause": [JOY_BUTTON_START],
		"move_left": [JOY_BUTTON_DPAD_LEFT],
		"move_right": [JOY_BUTTON_DPAD_RIGHT],
	}
	for action in keys:
		if not InputMap.has_action(action):
			InputMap.add_action(action, 0.25)
		for k in keys[action]:
			var e := InputEventKey.new()
			e.physical_keycode = k
			InputMap.action_add_event(action, e)
		for b in pads.get(action, []):
			var j := InputEventJoypadButton.new()
			j.button_index = b
			InputMap.action_add_event(action, j)
	for pair in [["move_left", -1.0], ["move_right", 1.0]]:
		var m := InputEventJoypadMotion.new()
		m.axis = JOY_AXIS_LEFT_X
		m.axis_value = pair[1]
		InputMap.action_add_event(pair[0], m)


# ---------------------------------------------------------------- restoration

## Start a wave of restoration spreading from world x.
func restore_wave(origin_x: float, max_radius: float, speed := 900.0) -> void:
	_waves.append({"x": origin_x, "r": 0.0, "max": max_radius, "speed": speed})


## Instantly restore a range (used when loading a save).
func restore_range(x0: float, x1: float) -> void:
	for i in MAP_RES:
		var wx := (i + 0.5) / MAP_RES * LEVEL_WIDTH
		if wx >= x0 and wx <= x1:
			restore_image.set_pixel(i, 0, Color(1, 0, 0))
	_map_dirty = true


func restore_at(world_x: float) -> float:
	var i := clampi(int(world_x / LEVEL_WIDTH * MAP_RES), 0, MAP_RES - 1)
	return restore_image.get_pixel(i, 0).r


func _process(delta: float) -> void:
	if not _waves.is_empty():
		for w in _waves:
			w.r = minf(w.r + w.speed * delta, w.max)
			var feather := 380.0
			var i0 := clampi(int((w.x - w.r - feather) / LEVEL_WIDTH * MAP_RES), 0, MAP_RES - 1)
			var i1 := clampi(int((w.x + w.r + feather) / LEVEL_WIDTH * MAP_RES), 0, MAP_RES - 1)
			for i in range(i0, i1 + 1):
				var wx := (i + 0.5) / MAP_RES * LEVEL_WIDTH
				var d := absf(wx - w.x)
				var v := 1.0 - smoothstep(w.r - feather, w.r, d)
				if w.r >= w.max:
					v = 1.0 if d <= w.max else v
				var cur := restore_image.get_pixel(i, 0).r
				if v > cur:
					restore_image.set_pixel(i, 0, Color(v, 0, 0))
		_waves = _waves.filter(func(w): return w.r < w.max)
		_map_dirty = true
	if _map_dirty:
		restore_texture.update(restore_image)
		_map_dirty = false
		restoration_changed.emit()
	if camera:
		var vp := camera.get_viewport_rect().size / camera.zoom
		RenderingServer.global_shader_parameter_set("cam_left", camera.get_screen_center_position().x - vp.x * 0.5)
		RenderingServer.global_shader_parameter_set("view_width", vp.x)


# ---------------------------------------------------------------- flow

func hint(text: String, duration := 5.0) -> void:
	hint_requested.emit(text, duration)


func set_flag(f: String) -> void:
	flags[f] = true
	save_game()


func has_flag(f: String) -> bool:
	return flags.get(f, false)


func reset_progress() -> void:
	flags = {}
	has_gear = false
	checkpoint = Vector2.ZERO
	restore_image.fill(Color(0, 0, 0))
	_waves.clear()
	_map_dirty = true
	save_game()


func set_paused(p: bool) -> void:
	get_tree().paused = p
	paused_changed.emit(p)


# ---------------------------------------------------------------- persistence

func save_game() -> void:
	var cfg := ConfigFile.new()
	cfg.load(SAVE_PATH)
	cfg.set_value("progress", "flags", flags)
	cfg.set_value("progress", "checkpoint", checkpoint)
	cfg.set_value("progress", "has_gear", has_gear)
	for k in settings:
		cfg.set_value("settings", k, settings[k])
	cfg.save(SAVE_PATH)


func load_progress() -> bool:
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) != OK:
		return false
	flags = cfg.get_value("progress", "flags", {})
	checkpoint = cfg.get_value("progress", "checkpoint", Vector2.ZERO)
	has_gear = cfg.get_value("progress", "has_gear", false)
	return not flags.is_empty()


func load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) == OK:
		for k in settings:
			settings[k] = cfg.get_value("settings", k, settings[k])
	apply_settings()


func apply_settings() -> void:
	var music := AudioServer.get_bus_index("Music")
	var sfx := AudioServer.get_bus_index("SFX")
	if music >= 0:
		AudioServer.set_bus_volume_db(music, linear_to_db(maxf(settings.music, 0.0001)))
	if sfx >= 0:
		AudioServer.set_bus_volume_db(sfx, linear_to_db(maxf(settings.sfx, 0.0001)))
	if not OS.has_feature("mobile") and not OS.has_feature("web"):
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if settings.fullscreen
			else DisplayServer.WINDOW_MODE_WINDOWED)
