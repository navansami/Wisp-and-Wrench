class_name Wisp
extends Node2D
## Wisp — a creature of living light. Click / tap the world to guide it.

enum State { HIDDEN, FOLLOW, TRAVEL, HOVER, SOCKETED, CONDUIT }

const LEASH := 1250.0
const SPEED := 900.0
const LIGHT_RADIUS := 470.0     # glyph slabs within this radius become solid
const SOCKET_SNAP := 150.0

var state := State.HIDDEN
var target := Vector2.ZERO
var socket: Node2D = null
var _pending_socket: Node2D = null
var _vel := Vector2.ZERO
var _t := 0.0
var _conduit: PackedVector2Array
var _conduit_i := 0
var _look := Vector2.RIGHT

var core: Sprite2D
var halo: Sprite2D
var wing_l: Sprite2D
var wing_r: Sprite2D
var eyes: Node2D
var lamp: PointLight2D
var trail: CPUParticles2D
var marker: Node2D


func _ready() -> void:
	add_to_group("wisp")
	z_index = 20
	halo = Art.glow(Art.WISP_CYAN, 150, 0.45)
	add_child(halo)
	var wtex := Art.tex("wisp_wing")
	for side in [-1, 1]:
		var w := Sprite2D.new()
		w.texture = wtex
		w.material = Art.add_material()
		w.centered = false
		# wing art: base at bottom-right, pointing up-left
		w.offset = Vector2(-wtex.get_width(), -wtex.get_height())
		var s := 46.0 / wtex.get_height()
		w.scale = Vector2(s * -side, s)
		w.position = Vector2(4 * side, -2)
		w.modulate = Color(0.8, 1.0, 1.0, 0.75)
		add_child(w)
		if side < 0:
			wing_l = w
		else:
			wing_r = w
	# a normal-blended cyan body so Wisp reads against bright skies too
	var body := Sprite2D.new()
	body.texture = Art.glow_texture(128, 0.8)
	body.modulate = Color(0.2, 0.75, 0.95, 0.85)
	body.scale = Vector2.ONE * (56.0 / 128.0)
	add_child(body)
	core = Art.glow(Color(0.85, 1.0, 1.0), 30, 1.3)
	add_child(core)
	var inner := Art.glow(Color(1, 1, 1), 12, 1.4)
	core.add_child(inner)
	inner.scale = Vector2.ONE * 0.45
	eyes = Node2D.new()
	eyes.draw.connect(_draw_eyes)
	add_child(eyes)
	lamp = Art.light(Art.WISP_CYAN, 380, 0.9)
	add_child(lamp)

	trail = CPUParticles2D.new()
	trail.amount = 48
	trail.lifetime = 1.1
	trail.local_coords = false
	trail.direction = Vector2.DOWN
	trail.spread = 180
	trail.initial_velocity_min = 4
	trail.initial_velocity_max = 30
	trail.gravity = Vector2(0, -18)
	trail.scale_amount_min = 2
	trail.scale_amount_max = 5
	trail.texture = Art.glow_texture(32, 1.5)
	trail.material = Art.add_material()
	var ramp := Gradient.new()
	ramp.set_color(0, Color(0.7, 1.4, 1.6, 1))
	ramp.set_color(1, Color(0.3, 0.9, 1.0, 0))
	trail.color_ramp = ramp
	trail.emission_shape = CPUParticles2D.EMISSION_SHAPE_SPHERE
	trail.emission_sphere_radius = 8
	add_child(trail)

	marker = Node2D.new()
	marker.top_level = true
	marker.z_index = 19
	marker.draw.connect(_draw_marker)
	add_child(marker)
	marker.modulate.a = 0.0
	_set_visible(false)


func _set_visible(on: bool) -> void:
	visible = on
	trail.emitting = on


func appear(at: Vector2) -> void:
	global_position = at
	state = State.FOLLOW
	_set_visible(true)
	scale = Vector2.ZERO
	var t := create_tween().set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
	t.tween_property(self, "scale", Vector2.ONE, 1.2)
	flash()


func flash() -> void:
	var b := Art.sparks(Art.WISP_CYAN, 40, 180, 320)
	b.gravity = Vector2.ZERO
	add_child(b)
	b.emitting = true
	get_tree().create_timer(1.5).timeout.connect(b.queue_free)
	var t := create_tween()
	t.tween_property(halo, "scale", halo.scale * 2.2, 0.15)
	t.tween_property(halo, "scale", halo.scale, 0.6)
	Sfx.play("chime", -4, randf_range(0.95, 1.1))


# ---------------------------------------------------------------- commands

func is_active() -> bool:
	return state != State.HIDDEN and not Game.has_flag("wisp_locked")


## Send Wisp toward a world point; snaps into nearby sockets.
func command(world_point: Vector2) -> void:
	if not is_active() or Game.input_locked:
		return
	var w: Node2D = Game.wrench
	var best: Node2D = null
	var bd := SOCKET_SNAP
	for s in get_tree().get_nodes_in_group("wisp_socket"):
		if not s.call("wants_wisp") or s.get("direct") == false:
			continue
		var d: float = (s.global_position - world_point).length()
		var r: float = s.get("snap_radius") if s.get("snap_radius") != null else SOCKET_SNAP
		if d < r and d < bd + r - SOCKET_SNAP:
			best = s
			bd = d
	_leave_socket()
	if best:
		var to := best.global_position
		if w and (to - w.global_position).length() > LEASH and not best.get("ignore_leash"):
			_tug(to)
			return
		_pending_socket = best
		target = to
		state = State.TRAVEL
	else:
		if w:
			var off := world_point - (w.global_position + Vector2(0, -90))
			if off.length() > LEASH:
				_tug(world_point)
				world_point = w.global_position + Vector2(0, -90) + off.limit_length(LEASH)
		target = world_point
		state = State.TRAVEL
		_pending_socket = null
	_show_marker(target)
	Sfx.play("whoosh", -10, randf_range(0.95, 1.15))


func recall() -> void:
	if not is_active():
		return
	_leave_socket()
	_pending_socket = null
	state = State.FOLLOW
	Sfx.play("chime", -12, 1.3)


func _leave_socket() -> void:
	if socket and is_instance_valid(socket):
		socket.call("release_wisp", self)
	socket = null


func _tug(_toward: Vector2) -> void:
	Game.hint("Wisp can't stray that far from Wrench.", 2.5)
	Sfx.play("tug", -8)


## Travel along a conduit polyline (global points), then socket at its end.
func enter_conduit(points: PackedVector2Array, end_socket: Node2D) -> void:
	_leave_socket()
	_conduit = points
	_conduit_i = 0
	_pending_socket = end_socket
	state = State.CONDUIT
	Sfx.play("conduit", -6)


func _show_marker(at: Vector2) -> void:
	marker.global_position = at
	marker.modulate.a = 1.0
	marker.scale = Vector2.ONE * 1.6
	var t := marker.create_tween().set_parallel()
	t.tween_property(marker, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK)
	t.tween_property(marker, "modulate:a", 0.0, 1.2).set_delay(0.4)


# ---------------------------------------------------------------- input

func _unhandled_input(event: InputEvent) -> void:
	if not is_active():
		return
	var pos := Vector2.INF
	if event is InputEventScreenTouch and event.pressed:
		var hud := get_tree().get_first_node_in_group("hud")
		if hud and hud.call("is_over_controls", event.position):
			return
		pos = get_viewport().get_canvas_transform().affine_inverse() * event.position
	elif event is InputEventMouseButton and event.pressed and event.device != InputEvent.DEVICE_ID_EMULATION:
		if event.button_index == MOUSE_BUTTON_LEFT:
			pos = get_global_mouse_position()
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			recall()
	elif event.is_action_pressed("wisp_recall"):
		recall()
	if pos != Vector2.INF:
		# tapping Wrench recalls Wisp
		if Game.wrench and (pos - (Game.wrench.global_position + Vector2(0, -70))).length() < 70:
			recall()
		else:
			command(pos)
		get_viewport().set_input_as_handled()


# ---------------------------------------------------------------- motion

func _process(delta: float) -> void:
	if state == State.HIDDEN:
		return
	_t += delta
	var w: Node2D = Game.wrench
	var goal := global_position
	var spring := 7.0
	match state:
		State.FOLLOW:
			if w:
				var f: float = w.get("facing") if w.get("facing") != null else 1.0
				goal = w.global_position + Vector2(-f * 70 + sin(_t * 1.3) * 26, -175 + sin(_t * 2.1) * 14)
			spring = 4.0
		State.TRAVEL:
			goal = target
			spring = 6.0
			if global_position.distance_to(target) < 16:
				if _pending_socket:
					_dock(_pending_socket)
				else:
					state = State.HOVER
		State.HOVER:
			goal = target + Vector2(sin(_t * 1.7) * 14, sin(_t * 2.3) * 10)
			spring = 3.0
			# keep leash if Wrench walks away
			if w and (global_position - w.global_position).length() > LEASH * 1.25:
				recall()
		State.SOCKETED:
			if socket and is_instance_valid(socket):
				goal = socket.global_position + Vector2(sin(_t * 3.0) * 5, cos(_t * 2.5) * 4)
			spring = 12.0
		State.CONDUIT:
			if _conduit_i < _conduit.size():
				var p := _conduit[_conduit_i]
				global_position = global_position.move_toward(p, 1100.0 * delta)
				if global_position.distance_to(p) < 4:
					_conduit_i += 1
				goal = global_position
			else:
				_dock(_pending_socket)
	if state != State.CONDUIT:
		# critically-damped spring with speed cap
		var desired := (goal - global_position) * spring
		_vel = _vel.lerp(desired.limit_length(SPEED * (1.6 if state == State.TRAVEL else 1.0)), minf(delta * 8.0, 1.0))
		global_position += _vel * delta
	_animate(delta)


func _dock(s: Node2D) -> void:
	_pending_socket = null
	if s and is_instance_valid(s) and s.call("wants_wisp"):
		socket = s
		state = State.SOCKETED
		s.call("accept_wisp", self)
		flash()
	else:
		state = State.HOVER
		target = global_position


func _animate(delta: float) -> void:
	var speed := _vel.length()
	var flap := sin(_t * (16.0 + speed * 0.02))
	wing_l.rotation = -0.25 + flap * 0.45
	wing_r.rotation = 0.25 - flap * 0.45
	var pulse := 1.0 + sin(_t * 4.0) * 0.08
	core.scale = Vector2.ONE * (60.0 / 256.0) * pulse
	halo.modulate.a = 0.85 + sin(_t * 2.0) * 0.15
	lamp.energy = 0.9 + sin(_t * 3.0) * 0.1
	if _vel.length() > 30:
		_look = _look.lerp(_vel.normalized(), minf(delta * 6, 1.0))
	elif Game.wrench:
		_look = _look.lerp((Game.wrench.global_position + Vector2(0, -80) - global_position).normalized(), minf(delta * 3, 1.0))
	eyes.queue_redraw()
	trail.amount = 48


func _draw_eyes() -> void:
	var o := _look * 4.0
	var blink := 1.0 if fmod(_t, 4.3) > 0.12 else 0.15
	for x in [-6.0, 6.0]:
		eyes.draw_set_transform(Vector2(x, -1) + o, 0.0, Vector2(1.0, blink))
		eyes.draw_circle(Vector2.ZERO, 3.2, Color(0.05, 0.2, 0.28, 0.9))
	eyes.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _draw_marker() -> void:
	marker.draw_arc(Vector2.ZERO, 24, 0, TAU, 40, Color(0.5, 1, 1, 0.8), 3, true)
	marker.draw_arc(Vector2.ZERO, 12, 0, TAU, 24, Color(0.5, 1, 1, 0.5), 2, true)


## How strongly Wisp lights a point (0..1), used by glyph slabs & reveals.
func light_at(p: Vector2) -> float:
	if state == State.HIDDEN:
		return 0.0
	return 1.0 - smoothstep(LIGHT_RADIUS * 0.6, LIGHT_RADIUS, global_position.distance_to(p))
