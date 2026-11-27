class_name Wrench
extends CharacterBody2D
## The little repair robot. Procedural cut-out puppet: body + two boots.

signal landed

const SPEED := 300.0
const ACCEL := 2200.0
const FRICTION := 2600.0
const AIR_ACCEL := 1500.0
const JUMP_VELOCITY := -860.0
const GRAVITY := 2300.0
const FALL_GRAVITY := 3000.0
const MAX_FALL := 1500.0
const COYOTE := 0.12
const JUMP_BUFFER := 0.14
const HEIGHT := 150.0          # visual height in px (body + boots)
const INTERACT_RANGE := 110.0

var facing := 1.0
var awake := false
var grabbed = null       # crate being pushed / pulled
var hold_progress := 0.0
var hold_target = null
var _coyote := 0.0
var _jump_buffer := 0.0
var _walk_phase := 0.0
var _was_on_floor := true
var _blink := 2.0
var _land_squash := 0.0
var _safe_pos := Vector2.ZERO
var _touch_axis := 0.0
var _touch_jump := false
var _touch_interact := false

var rig: Node2D
var body: Sprite2D
var boot_back: Sprite2D
var boot_front: Sprite2D
var eye_glows: Array[Sprite2D] = []
var eye_lids: Array[Polygon2D] = []
var eye_light: PointLight2D
var dust: CPUParticles2D
var prompt: Node2D
var hold_ring: Node2D
var gear_icon: Sprite2D


func _ready() -> void:
	add_to_group("wrench")
	collision_layer = 2
	collision_mask = 1 | 4
	floor_snap_length = 14.0
	floor_max_angle = deg_to_rad(50)
	var shape := CapsuleShape2D.new()
	shape.radius = 34
	shape.height = 132
	var cs := CollisionShape2D.new()
	cs.shape = shape
	cs.position = Vector2(0, -66)
	add_child(cs)
	_build_rig()
	_safe_pos = global_position


func _build_rig() -> void:
	rig = Node2D.new()
	add_child(rig)
	var meta: Dictionary = _meta()
	var btex := Art.tex("wrench_boot")
	var boot_scale := 44.0 / btex.get_height()
	boot_back = Sprite2D.new()
	boot_back.texture = btex
	boot_back.scale = Vector2.ONE * boot_scale
	boot_back.offset = Vector2(0, -btex.get_height() * 0.5)
	boot_back.modulate = Color(0.72, 0.7, 0.68)
	rig.add_child(boot_back)

	body = Sprite2D.new()
	body.texture = Art.tex("wrench_body")
	var bh := float(body.texture.get_height())
	var bw := float(body.texture.get_width())
	var s := (HEIGHT - 34.0) / bh
	body.scale = Vector2.ONE * s
	body.offset = Vector2(0, -bh * 0.5)
	body.position = Vector2(-6, -30)
	rig.add_child(body)

	# eyes: glow + lid, positioned from art metadata
	var eyes: Array = meta.get("eyes", [])
	if eyes.is_empty():
		eyes = [{"x": bw * 0.74, "y": bh * 0.32, "w": 40, "h": 100}, {"x": bw * 0.86, "y": bh * 0.33, "w": 28, "h": 100}]
	for e in eyes:
		var p := Vector2(e.x - bw * 0.5, e.y - bh)  # relative to body bottom-center, in texture px
		var g := Art.glow(Art.WISP_CYAN, e.h * 0.55, 0.9)
		g.position = p
		g.scale = Vector2(e.w / 90.0, e.h / 120.0) * 1.4
		body.add_child(g)
		eye_glows.append(g)
		var lid := Polygon2D.new()
		lid.color = Color(0.08, 0.1, 0.12)
		var hw: float = e.w * 0.75
		var hh: float = e.h * 0.62
		lid.polygon = PackedVector2Array([Vector2(-hw, -hh), Vector2(hw, -hh), Vector2(hw, hh), Vector2(-hw, hh)])
		lid.position = p
		lid.scale = Vector2(1, 0)
		body.add_child(lid)
		eye_lids.append(lid)

	boot_front = Sprite2D.new()
	boot_front.texture = btex
	boot_front.scale = Vector2.ONE * boot_scale
	boot_front.offset = boot_back.offset
	rig.add_child(boot_front)

	eye_light = Art.light(Art.WISP_CYAN, 120, 0.5)
	eye_light.position = Vector2(20, -95)
	rig.add_child(eye_light)

	gear_icon = Sprite2D.new()
	gear_icon.texture = Art.tex("gear")
	gear_icon.scale = Vector2.ONE * (34.0 / gear_icon.texture.get_height())
	gear_icon.position = Vector2(-44, -70)
	gear_icon.visible = false
	rig.add_child(gear_icon)

	dust = CPUParticles2D.new()
	dust.emitting = false
	dust.one_shot = true
	dust.amount = 14
	dust.lifetime = 0.6
	dust.explosiveness = 1.0
	dust.direction = Vector2.UP
	dust.spread = 80
	dust.initial_velocity_min = 40
	dust.initial_velocity_max = 120
	dust.gravity = Vector2(0, -40)
	dust.scale_amount_min = 6
	dust.scale_amount_max = 12
	dust.texture = Art.glow_texture(32, 1.0)
	dust.color = Color(0.85, 0.8, 0.7, 0.35)
	add_child(dust)

	prompt = _make_prompt()
	add_child(prompt)
	hold_ring = Node2D.new()
	hold_ring.position = Vector2(0, -200)
	hold_ring.draw.connect(_draw_ring)
	add_child(hold_ring)
	set_awake(false, true)


func _meta() -> Dictionary:
	var f := FileAccess.open("res://assets/art/art_meta.json", FileAccess.READ)
	if f == null:
		return {}
	var d = JSON.parse_string(f.get_as_text())
	return d.get("wrench_body", {}) if d is Dictionary else {}


func _make_prompt() -> Node2D:
	var n := Node2D.new()
	n.position = Vector2(0, -205)
	var g := Art.glow(Art.WISP_CYAN, 26, 0.5)
	n.add_child(g)
	var l := Label.new()
	l.text = "E" if not Game.is_touch else "✋"
	l.add_theme_font_size_override("font_size", 26)
	l.add_theme_color_override("font_color", Color(1, 1, 1, 0.95))
	l.add_theme_constant_override("outline_size", 6)
	l.add_theme_color_override("font_outline_color", Color(0.05, 0.12, 0.15, 0.8))
	l.size = Vector2(40, 40)
	l.position = Vector2(-20, -20)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	n.add_child(l)
	n.modulate.a = 0.0
	return n


func set_awake(on: bool, instant := false) -> void:
	awake = on
	for g in eye_glows:
		var tgt := 1.0 if on else 0.0
		if instant:
			g.modulate.a = tgt
		else:
			var t := create_tween()
			# flicker on like an old bulb
			t.tween_property(g, "modulate:a", 0.8, 0.08)
			t.tween_property(g, "modulate:a", 0.1, 0.1)
			t.tween_property(g, "modulate:a", 0.9, 0.06)
			t.tween_property(g, "modulate:a", 0.2, 0.18)
			t.tween_property(g, "modulate:a", tgt, 0.4)
	for lid in eye_lids:
		lid.scale.y = 0.0 if on else 1.0
	eye_light.energy = 0.5 if on else 0.0


# ---------------------------------------------------------------- touch API

func set_touch_axis(v: float) -> void:
	_touch_axis = v


func set_touch_jump(down: bool) -> void:
	_touch_jump = down
	if down:
		_jump_buffer = JUMP_BUFFER


func set_touch_interact(down: bool) -> void:
	_touch_interact = down
	if down:
		_on_interact_pressed()


# ---------------------------------------------------------------- update

func _physics_process(delta: float) -> void:
	var controllable := awake and not Game.input_locked
	var axis := 0.0
	if controllable:
		axis = clampf(Input.get_axis("move_left", "move_right") + _touch_axis, -1.0, 1.0)
		if Input.is_action_just_pressed("jump"):
			_jump_buffer = JUMP_BUFFER
		if Input.is_action_just_pressed("interact"):
			_on_interact_pressed()

	var on_floor := is_on_floor()
	_coyote = COYOTE if on_floor else _coyote - delta
	_jump_buffer -= delta

	# gravity
	var g := GRAVITY if velocity.y < 0 and (Input.is_action_pressed("jump") or _touch_jump) else FALL_GRAVITY
	if not on_floor:
		velocity.y = minf(velocity.y + g * delta, MAX_FALL)

	# grabbing crate: slower, no jump, facing locked
	var speed := SPEED
	if grabbed:
		speed = SPEED * 0.55
		if not _interact_held() or not is_instance_valid(grabbed) or absf(grabbed.global_position.x - global_position.x) > 150:
			_release()

	# horizontal
	var target := axis * speed
	var a := ACCEL if on_floor else AIR_ACCEL
	if absf(axis) < 0.05:
		a = FRICTION if on_floor else AIR_ACCEL * 0.5
	velocity.x = move_toward(velocity.x, target, a * delta)
	if absf(axis) > 0.1 and not grabbed:
		facing = signf(axis)

	# jump
	if _jump_buffer > 0 and _coyote > 0 and not grabbed and controllable:
		velocity.y = JUMP_VELOCITY
		_jump_buffer = 0
		_coyote = 0
		Sfx.play("jump", -6)
		_land_squash = -0.12

	if grabbed:
		grabbed.call("push", velocity.x, delta)   # crate leads, then Wrench follows

	move_and_slide()

	if on_floor and not _was_on_floor:
		_on_land()
	_was_on_floor = is_on_floor()
	if is_on_floor() and get_floor_normal().y < -0.8 and not grabbed:
		var col := get_last_slide_collision()
		if col and col.get_collider() is Node and (col.get_collider() as Node).is_in_group("ground"):
			_safe_pos = global_position

	# fell into the void: Wisp carries us back
	if global_position.y > 1400:
		_respawn()

	_update_hold(delta, controllable)


func _interact_held() -> bool:
	return Input.is_action_pressed("interact") or _touch_interact


func _on_land() -> void:
	landed.emit()
	dust.restart()
	_land_squash = 0.18
	Sfx.play("land", -10)


func _respawn() -> void:
	velocity = Vector2.ZERO
	_release()
	global_position = _safe_pos + Vector2(-facing * 40, -20)
	Game.hint("Wisp carried you back to safety.", 2.5)
	if Game.wisp:
		Game.wisp.call("flash")


# ---------------------------------------------------------------- interaction

func nearest_interactable() -> Node2D:
	var best: Node2D = null
	var bd := INTERACT_RANGE
	for n in get_tree().get_nodes_in_group("interactable"):
		if not n.call("can_interact", self):
			continue
		var d: float = (n.global_position - global_position).length()
		var r: float = n.get("interact_radius") if n.get("interact_radius") != null else INTERACT_RANGE
		if d < r and d < bd + r - INTERACT_RANGE:
			best = n
			bd = d
	return best


func _on_interact_pressed() -> void:
	if not awake or Game.input_locked:
		return
	var n := nearest_interactable()
	if n == null:
		return
	if n.is_in_group("grabbable") and is_on_floor():
		grabbed = n
		n.call("set_grabbed", true)
		facing = signf(n.global_position.x - global_position.x)
		Sfx.play("grab", -6)
	elif n.get("hold_time") != null and n.hold_time > 0.0:
		hold_target = n
		hold_progress = 0.0
	else:
		n.call("interact", self)


func _release() -> void:
	if grabbed and is_instance_valid(grabbed):
		grabbed.call("set_grabbed", false)
	grabbed = null


func _update_hold(delta: float, controllable: bool) -> void:
	if hold_target:
		var still_valid: bool = is_instance_valid(hold_target) and controllable and _interact_held() \
			and (hold_target.global_position - global_position).length() < INTERACT_RANGE * 1.6 \
			and hold_target.call("can_interact", self)
		if still_valid:
			hold_progress += delta / hold_target.hold_time
			if int(hold_progress * 8) != int((hold_progress - delta / hold_target.hold_time) * 8):
				Sfx.play("ratchet", -8, randf_range(0.9, 1.2))
			if hold_progress >= 1.0:
				var t = hold_target
				hold_target = null
				hold_progress = 0.0
				t.call("interact", self)
		else:
			hold_target = null
			hold_progress = 0.0
	hold_ring.queue_redraw()


func _draw_ring() -> void:
	if hold_progress <= 0.0:
		return
	hold_ring.draw_arc(Vector2.ZERO, 26, -PI / 2, -PI / 2 + TAU, 48, Color(0, 0, 0, 0.35), 7, true)
	hold_ring.draw_arc(Vector2.ZERO, 26, -PI / 2, -PI / 2 + TAU * hold_progress, 48, Art.WISP_CYAN, 5, true)


# ---------------------------------------------------------------- animation

func _process(delta: float) -> void:
	var on_floor := is_on_floor()
	var spd := absf(velocity.x)
	var moving := on_floor and spd > 20
	rig.scale.x = lerpf(rig.scale.x, facing, minf(delta * 14, 1.0))
	gear_icon.visible = Game.has_gear

	if moving:
		_walk_phase += delta * (6.0 + spd * 0.028)
		if int(_walk_phase / PI) != int((_walk_phase - delta * (6.0 + spd * 0.028)) / PI):
			Sfx.play("step", -14, randf_range(0.85, 1.15))
	else:
		_walk_phase = lerpf(_walk_phase, roundf(_walk_phase / PI) * PI, minf(delta * 10, 1.0))

	var stride := clampf(spd / SPEED, 0.0, 1.0) * (0.6 if grabbed else 1.0)
	var ph := _walk_phase
	# boots trace ellipses, opposite phase
	boot_front.position = Vector2(cos(ph) * 20 * stride + 8, -maxf(sin(ph), 0.0) * 16 * stride)
	boot_back.position = Vector2(cos(ph + PI) * 20 * stride - 8, -maxf(sin(ph + PI), 0.0) * 16 * stride)
	boot_front.rotation = -sin(ph) * 0.25 * stride
	boot_back.rotation = -sin(ph + PI) * 0.25 * stride

	# body bob, lean and squash
	_land_squash = lerpf(_land_squash, 0.0, minf(delta * 9, 1.0))
	var bob := absf(sin(ph)) * 5.0 * stride
	var idle := sin(Time.get_ticks_msec() * 0.0025) * 1.6 * (1.0 - stride)
	body.position.y = -30 - bob + idle + _land_squash * 20
	var lean := 0.0
	if not on_floor:
		lean = clampf(velocity.y / 2000.0, -0.15, 0.2)
	elif grabbed:
		lean = 0.18 * signf(velocity.x) * facing
	else:
		lean = stride * 0.07
	body.rotation = lerpf(body.rotation, lean, minf(delta * 10, 1.0))
	var sq := 1.0 + _land_squash
	body.scale = Vector2.ONE * ((HEIGHT - 34.0) / body.texture.get_height()) * Vector2(1.0 + (sq - 1.0) * 0.6, 2.0 - sq)
	if not on_floor:
		boot_front.position.y = -6
		boot_back.position.y = -10
		boot_front.rotation = 0.2
		boot_back.rotation = 0.1

	# blink
	if awake:
		_blink -= delta
		if _blink < 0:
			_blink = randf_range(2.5, 5.5)
			for lid in eye_lids:
				var t := create_tween()
				t.tween_property(lid, "scale:y", 1.0, 0.06)
				t.tween_property(lid, "scale:y", 0.0, 0.1)

	# interaction prompt
	var near := nearest_interactable() if awake and not Game.input_locked and not grabbed else null
	var tgt := 1.0 if near else 0.0
	prompt.modulate.a = lerpf(prompt.modulate.a, tgt, minf(delta * 10, 1.0))
	if near:
		prompt.global_position = prompt.global_position.lerp(near.global_position + Vector2(0, -near.get("prompt_height") if near.get("prompt_height") != null else -170), minf(delta * 12, 1.0))
	prompt.position.y += sin(Time.get_ticks_msec() * 0.005) * 0.3
