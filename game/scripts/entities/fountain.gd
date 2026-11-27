class_name Fountain
extends Node2D
## The garden fountain. Flows when the valve is open AND the pump has power.

signal flowing

const HEIGHT := 270.0
var valve: Valve
var pump: WispSocket
var is_flowing := false
var _streams: Array[ColorRect] = []
var _spray: CPUParticles2D
var _glow: Sprite2D
var _water_shader: Shader


func _ready() -> void:
	var s := Art.prop("fountain", HEIGHT)
	add_child(s)
	_water_shader = load("res://shaders/water.gdshader")
	var w := HEIGHT * 983.0 / 796.0
	# spout from the top bowl into the basin, two overflow curtains, and the pool
	_add_stream(Rect2(-9, -HEIGHT * 1.0, 18, HEIGHT * 0.3), 1.0)
	_add_stream(Rect2(-w * 0.19 - 8, -HEIGHT * 0.7, 16, HEIGHT * 0.36), 1.0)
	_add_stream(Rect2(w * 0.19 - 8, -HEIGHT * 0.7, 16, HEIGHT * 0.36), 1.0)
	_spray = CPUParticles2D.new()
	_spray.emitting = false
	_spray.amount = 36
	_spray.lifetime = 1.0
	_spray.position = Vector2(0, -HEIGHT * 1.02)
	_spray.direction = Vector2.UP
	_spray.spread = 35
	_spray.initial_velocity_min = 60
	_spray.initial_velocity_max = 140
	_spray.gravity = Vector2(0, 420)
	_spray.scale_amount_min = 2
	_spray.scale_amount_max = 5
	_spray.texture = Art.glow_texture(32, 1.5)
	_spray.material = Art.add_material()
	_spray.color = Color(0.6, 1.0, 1.0, 0.45)
	add_child(_spray)
	_glow = Art.glow(Art.WISP_CYAN, 200, 0.28)
	_glow.position = Vector2(0, -HEIGHT * 0.5)
	_glow.modulate.a = 0.0
	add_child(_glow)
	if valve:
		valve.turned.connect(_check)
	if pump:
		pump.powered_changed.connect(func(_on): _check())


func _add_stream(r: Rect2, flow: float) -> void:
	var c := ColorRect.new()
	c.position = r.position
	c.size = r.size
	var m := ShaderMaterial.new()
	m.shader = _water_shader
	m.set_shader_parameter("flow", flow)
	m.set_shader_parameter("amount", 0.0)
	c.material = m
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(c)
	_streams.append(c)


func _check() -> void:
	if is_flowing:
		return
	if valve and valve.is_turned and pump and pump.powered:
		start(false)
	elif valve and valve.is_turned:
		Game.hint("The valve is open, but the pump is asleep. Its conduit starts somewhere nearby...", 5.0)
	elif pump and pump.powered:
		Game.hint("The pump hums. Now open the valve.", 3.5)


func start(instant: bool) -> void:
	is_flowing = true
	if pump:
		pump.latch = true
	_spray.emitting = true
	for i in _streams.size():
		var m: ShaderMaterial = _streams[i].material
		if instant:
			m.set_shader_parameter("amount", 1.0)
		else:
			var t := create_tween()
			t.tween_interval(i * 0.5)
			t.tween_method(func(v): m.set_shader_parameter("amount", v), 0.0, 1.0, 1.2)
	if instant:
		_glow.modulate.a = 1.0
	else:
		create_tween().tween_property(_glow, "modulate:a", 1.0, 2.0)
		Sfx.play("water_start", 0)
	Sfx.loop_at("water", self, -8)
	if not instant:
		flowing.emit()
