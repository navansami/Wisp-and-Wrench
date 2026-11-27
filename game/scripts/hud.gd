class_name Hud
extends CanvasLayer
## Hints, title & chapter cards, touch controls, pause menu, fades.

signal start_requested(continue_game: bool)

const TITLE_FONT := preload("res://assets/fonts/Cinzel.ttf")
const UI_FONT := preload("res://assets/fonts/Nunito.ttf")

var _hint: Label
var _hint_tween: Tween
var _card: Control
var _fade: ColorRect
var _title: Control
var _pause: Control
var _touch: Control
var _buttons := {}             # name -> {center, radius, node}
var _touch_owner := {}         # touch index -> button name
var title_open := false


func _ready() -> void:
	layer = 10
	add_to_group("hud")
	process_mode = Node.PROCESS_MODE_ALWAYS
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	_hint = Label.new()
	_hint.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_hint.offset_top = -170
	_hint.offset_bottom = -110
	_hint.offset_left = -700
	_hint.offset_right = 700
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_style_label(_hint, UI_FONT, 30, Color(1, 0.97, 0.9))
	_hint.modulate.a = 0
	root.add_child(_hint)

	_card = _make_card()
	root.add_child(_card)

	_touch = Control.new()
	_touch.set_anchors_preset(Control.PRESET_FULL_RECT)
	_touch.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_touch.draw.connect(_draw_touch)
	_touch.visible = Game.is_touch
	root.add_child(_touch)
	_touch.resized.connect(_layout_touch)

	_pause = _make_pause()
	root.add_child(_pause)

	_title = _make_title()
	root.add_child(_title)

	_fade = ColorRect.new()
	_fade.color = Color(0.03, 0.04, 0.06, 1)
	_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_fade)

	Game.hint_requested.connect(show_hint)
	_layout_touch()


func _style_label(l: Label, font: Font, size: int, color: Color) -> void:
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0.02, 0.05, 0.08, 0.7))
	l.add_theme_constant_override("shadow_offset_x", 0)
	l.add_theme_constant_override("shadow_offset_y", 3)
	l.add_theme_constant_override("shadow_outline_size", 10)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE


# ---------------------------------------------------------------- fades & hints

func fade_in(time := 2.0) -> void:
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	create_tween().tween_property(_fade, "color:a", 0.0, time)


func fade_out(time := 1.5) -> Tween:
	var t := create_tween()
	t.tween_property(_fade, "color:a", 1.0, time)
	return t


func show_hint(text: String, duration := 5.0) -> void:
	if _hint_tween:
		_hint_tween.kill()
	_hint.text = text
	_hint_tween = create_tween()
	_hint_tween.tween_property(_hint, "modulate:a", 1.0, 0.5)
	_hint_tween.tween_interval(duration)
	_hint_tween.tween_property(_hint, "modulate:a", 0.0, 0.8)


# ---------------------------------------------------------------- cards

func _make_card() -> Control:
	var c := VBoxContainer.new()
	c.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	c.offset_left = -800
	c.offset_right = 800
	c.offset_top = 140
	c.offset_bottom = 400
	c.alignment = BoxContainer.ALIGNMENT_CENTER
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var small := Label.new()
	small.name = "Small"
	small.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(small, UI_FONT, 26, Color(0.85, 0.95, 0.95, 0.9))
	small.add_theme_constant_override("line_spacing", 4)
	c.add_child(small)
	var big := Label.new()
	big.name = "Big"
	big.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(big, TITLE_FONT, 64, Color(1, 0.94, 0.8))
	c.add_child(big)
	c.modulate.a = 0
	return c


func show_card(small: String, big: String, hold := 3.5) -> void:
	_card.get_node("Small").text = small.to_upper()
	_card.get_node("Big").text = big
	var t := create_tween()
	t.tween_property(_card, "modulate:a", 1.0, 1.2)
	t.tween_interval(hold)
	t.tween_property(_card, "modulate:a", 0.0, 1.5)


# ---------------------------------------------------------------- title

func _make_title() -> Control:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.visible = false
	var v := VBoxContainer.new()
	v.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	v.offset_left = -700
	v.offset_right = 700
	v.offset_top = -330
	v.offset_bottom = 330
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 14)
	root.add_child(v)
	var logo := Label.new()
	logo.text = "Wisp & Wrench"
	logo.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(logo, TITLE_FONT, 118, Color(1, 0.93, 0.76))
	logo.add_theme_constant_override("shadow_outline_size", 24)
	logo.add_theme_color_override("font_shadow_color", Color(0.05, 0.12, 0.15, 0.55))
	v.add_child(logo)
	var tag := Label.new()
	tag.text = "A little robot. A living light. A forgotten world."
	tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(tag, UI_FONT, 30, Color(0.85, 0.97, 1.0, 0.95))
	v.add_child(tag)
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0, 50)
	v.add_child(spacer)
	var btns := VBoxContainer.new()
	btns.name = "Buttons"
	btns.alignment = BoxContainer.ALIGNMENT_CENTER
	btns.add_theme_constant_override("separation", 12)
	v.add_child(btns)
	return root


func show_title(has_save: bool) -> void:
	title_open = true
	_title.visible = true
	_title.mouse_filter = Control.MOUSE_FILTER_STOP
	var btns: VBoxContainer = _title.get_node("VBoxContainer/Buttons") if _title.has_node("VBoxContainer/Buttons") else _title.get_child(0).get_node("Buttons")
	for c in btns.get_children():
		c.queue_free()
	if has_save:
		btns.add_child(_button("Continue", func(): _start(true)))
		btns.add_child(_button("New Journey", func(): _start(false)))
	else:
		btns.add_child(_button("Begin", func(): _start(false)))
	if not OS.has_feature("web") and not OS.has_feature("mobile"):
		btns.add_child(_button("Quit", func(): get_tree().quit()))
	_title.modulate.a = 0
	create_tween().tween_property(_title, "modulate:a", 1.0, 2.5).set_delay(1.0)
	await get_tree().process_frame
	if btns.get_child_count() > 0:
		btns.get_child(0).grab_focus()


func _start(cont: bool) -> void:
	if not title_open:
		return
	title_open = false
	_title.mouse_filter = Control.MOUSE_FILTER_IGNORE
	Sfx.play("chime", -4)
	var t := create_tween()
	t.tween_property(_title, "modulate:a", 0.0, 1.2)
	t.tween_callback(func(): _title.visible = false)
	start_requested.emit(cont)


func _button(text: String, cb: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(360, 72)
	b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	b.add_theme_font_override("font", UI_FONT)
	b.add_theme_font_size_override("font_size", 32)
	b.add_theme_color_override("font_color", Color(1, 0.96, 0.88))
	b.add_theme_color_override("font_hover_color", Color(1, 1, 1))
	b.add_theme_color_override("font_focus_color", Color(1, 1, 1))
	for st in ["normal", "hover", "pressed", "focus"]:
		var sb := StyleBoxFlat.new()
		sb.bg_color = {"normal": Color(0.08, 0.16, 0.18, 0.55), "hover": Color(0.16, 0.36, 0.38, 0.75),
			"pressed": Color(0.2, 0.5, 0.52, 0.85), "focus": Color(0.16, 0.36, 0.38, 0.75)}[st]
		sb.set_corner_radius_all(36)
		sb.border_color = Color(0.55, 0.95, 1.0, 0.5 if st == "normal" else 0.9)
		sb.set_border_width_all(2)
		sb.shadow_color = Color(0.3, 0.9, 1.0, 0.25 if st != "normal" else 0.0)
		sb.shadow_size = 14
		b.add_theme_stylebox_override(st, sb)
	b.pressed.connect(cb)
	b.mouse_entered.connect(func(): Sfx.play("tick", -14))
	return b


# ---------------------------------------------------------------- pause

func _make_pause() -> Control:
	var root := ColorRect.new()
	root.color = Color(0.03, 0.06, 0.08, 0.6)
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.visible = false
	var v := VBoxContainer.new()
	v.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	v.offset_left = -300
	v.offset_right = 300
	v.offset_top = -330
	v.offset_bottom = 330
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 14)
	root.add_child(v)
	var l := Label.new()
	l.text = "Paused"
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(l, TITLE_FONT, 72, Color(1, 0.93, 0.78))
	v.add_child(l)
	v.add_child(_button("Resume", func(): set_paused(false)))
	v.add_child(_slider("Music", "music"))
	v.add_child(_slider("Effects", "sfx"))
	if not OS.has_feature("web") and not OS.has_feature("mobile"):
		v.add_child(_button("Toggle Fullscreen", func():
			Game.settings.fullscreen = not Game.settings.fullscreen
			Game.apply_settings()
			Game.save_game()))
	v.add_child(_button("Restart Chapter", func():
		set_paused(false)
		Game.reset_progress()
		get_tree().reload_current_scene()))
	if not OS.has_feature("web") and not OS.has_feature("mobile"):
		v.add_child(_button("Quit", func(): get_tree().quit()))
	return root


func _slider(label: String, key: String) -> Control:
	var h := HBoxContainer.new()
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_theme_constant_override("separation", 16)
	var l := Label.new()
	l.text = label
	l.custom_minimum_size = Vector2(130, 0)
	_style_label(l, UI_FONT, 28, Color(0.95, 0.95, 0.9))
	h.add_child(l)
	var s := HSlider.new()
	s.min_value = 0
	s.max_value = 1
	s.step = 0.05
	s.value = Game.settings[key]
	s.custom_minimum_size = Vector2(260, 40)
	s.value_changed.connect(func(v):
		Game.settings[key] = v
		Game.apply_settings())
	s.drag_ended.connect(func(_c): Game.save_game())
	h.add_child(s)
	return h


func set_paused(p: bool) -> void:
	if title_open:
		return
	_pause.visible = p
	Game.set_paused(p)
	if p:
		var first := _pause.get_child(0).get_child(1)
		if first is Control:
			first.grab_focus()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("pause"):
		set_paused(not get_tree().paused)
		get_viewport().set_input_as_handled()
	elif title_open and (event is InputEventKey or event is InputEventJoypadButton) and event.is_pressed() \
			and not event.is_action("ui_accept") and not event.is_action("ui_up") and not event.is_action("ui_down"):
		pass


# ---------------------------------------------------------------- touch controls

func _layout_touch() -> void:
	var s := _touch.size if _touch.size != Vector2.ZERO else get_viewport().get_visible_rect().size
	var r := 78.0
	var m := 40.0
	_buttons = {
		"left": {"c": Vector2(m + r, s.y - m - r), "r": r},
		"right": {"c": Vector2(m + r * 3.4, s.y - m - r), "r": r},
		"jump": {"c": Vector2(s.x - m - r, s.y - m - r), "r": r},
		"interact": {"c": Vector2(s.x - m - r * 3.4, s.y - m - r * 0.75), "r": r * 0.85},
		"recall": {"c": Vector2(s.x - m - r * 0.9, s.y - m - r * 3.3), "r": r * 0.6},
		"pause": {"c": Vector2(s.x - 70, 70), "r": 44.0},
	}
	_touch.queue_redraw()


func is_over_controls(p: Vector2) -> bool:
	if not _touch.visible:
		return false
	for k in _buttons:
		if p.distance_to(_buttons[k].c) < _buttons[k].r * 1.35:
			return true
	return false


func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch and not _touch.visible and not title_open:
		# first touch on a desktop-with-touchscreen: switch on controls
		_touch.visible = true
		Game.is_touch = true
	if not _touch.visible or title_open:
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			for k in _buttons:
				if event.position.distance_to(_buttons[k].c) < _buttons[k].r * 1.35:
					_touch_owner[event.index] = k
					_press(k, true)
					get_viewport().set_input_as_handled()
					break
		elif _touch_owner.has(event.index):
			_press(_touch_owner[event.index], false)
			_touch_owner.erase(event.index)
			get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag and _touch_owner.has(event.index):
		var k: String = _touch_owner[event.index]
		if k in ["left", "right"]:
			# slide between left/right without lifting
			var nk := "left" if event.position.x < (_buttons.left.c.x + _buttons.right.c.x) * 0.5 else "right"
			if nk != k:
				_press(k, false)
				_touch_owner[event.index] = nk
				_press(nk, true)
		get_viewport().set_input_as_handled()


var _held := {}


func _press(k: String, down: bool) -> void:
	_held[k] = down
	var w: Node = Game.wrench
	match k:
		"left", "right":
			var axis := (1.0 if _held.get("right", false) else 0.0) - (1.0 if _held.get("left", false) else 0.0)
			if w:
				w.call("set_touch_axis", axis)
		"jump":
			if w:
				w.call("set_touch_jump", down)
		"interact":
			if w:
				w.call("set_touch_interact", down)
		"recall":
			if down and Game.wisp:
				Game.wisp.call("recall")
		"pause":
			if down:
				set_paused(not get_tree().paused)
	_touch.queue_redraw()


func _draw_touch() -> void:
	for k in _buttons:
		if k == "recall" and not (Game.wisp and Game.wisp.call("is_active")):
			continue
		var b: Dictionary = _buttons[k]
		var held: bool = _held.get(k, false)
		_touch.draw_circle(b.c, b.r, Color(0.05, 0.1, 0.12, 0.42 if held else 0.28))
		_touch.draw_arc(b.c, b.r, 0, TAU, 48, Color(0.6, 0.95, 1.0, 0.8 if held else 0.45), 3, true)
		var col := Color(1, 1, 1, 0.85)
		var c: Vector2 = b.c
		var r: float = b.r * 0.38
		match k:
			"left":
				_touch.draw_colored_polygon(PackedVector2Array([c + Vector2(-r, 0), c + Vector2(r * 0.7, -r), c + Vector2(r * 0.7, r)]), col)
			"right":
				_touch.draw_colored_polygon(PackedVector2Array([c + Vector2(r, 0), c + Vector2(-r * 0.7, -r), c + Vector2(-r * 0.7, r)]), col)
			"jump":
				_touch.draw_colored_polygon(PackedVector2Array([c + Vector2(0, -r), c + Vector2(r, r * 0.6), c + Vector2(-r, r * 0.6)]), col)
			"interact":
				_touch.draw_arc(c, r * 0.9, 0, TAU, 24, col, 5, true)
				_touch.draw_circle(c, r * 0.35, col)
			"recall":
				_touch.draw_circle(c, r * 0.7, Color(0.6, 1.0, 1.0, 0.95))
			"pause":
				_touch.draw_rect(Rect2(c + Vector2(-r * 0.7, -r), Vector2(r * 0.5, r * 2)), col)
				_touch.draw_rect(Rect2(c + Vector2(r * 0.2, -r), Vector2(r * 0.5, r * 2)), col)
