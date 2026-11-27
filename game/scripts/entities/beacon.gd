class_name Beacon
extends Node2D
## The First Beacon. Wrench turns the key; Wisp enters the crystal lens.

signal ignited

const HEIGHT := 760.0
var core: WispSocket
var key: Valve
var lit := false
var _beam: Sprite2D
var _beam_glow: Sprite2D


func _ready() -> void:
	var s := Art.prop("beacon_tower", HEIGHT)
	s.z_index = -3
	add_child(s)
	core = WispSocket.new()
	core.position = Vector2(4, -HEIGHT * 0.94)
	core.snap_radius = 200
	core.ignore_leash = false
	add_child(core)
	key = Valve.new()
	key.position = Vector2(170, 0)
	add_child(key)
	_beam = Sprite2D.new()
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 0))
	g.set_color(1, Color(1, 1, 1, 0))
	g.add_point(0.5, Color(1, 1, 1, 1))
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.width = 64
	gt.height = 4
	_beam.texture = gt
	_beam.material = Art.add_material()
	_beam.centered = true
	_beam.offset = Vector2(0, -2)
	_beam.position = core.position
	_beam.scale = Vector2(1.2, 0)
	_beam.modulate = Color(0.7, 1.4, 1.5)
	add_child(_beam)
	_beam_glow = Art.glow(Art.WISP_CYAN, 400, 1.0)
	_beam_glow.position = core.position
	_beam_glow.modulate.a = 0.0
	add_child(_beam_glow)
	core.powered_changed.connect(func(_on): _check())
	key.turned.connect(_check)


func _check() -> void:
	if lit:
		return
	if core.powered and key.is_turned:
		ignite(false)
	elif key.is_turned:
		Game.hint("The beacon's lens waits for light...", 3.5)
	elif core.powered:
		Game.hint("Wisp fills the lens. Turn the beacon's key!", 3.5)


func ignite(instant: bool) -> void:
	lit = true
	core.latch = true
	if instant:
		_beam.scale = Vector2(1.6, 900)
		_beam_glow.modulate.a = 1.0
		return
	var t := create_tween().set_trans(Tween.TRANS_EXPO).set_ease(Tween.EASE_OUT)
	t.tween_property(_beam_glow, "modulate:a", 1.0, 0.8)
	t.parallel().tween_property(_beam, "scale", Vector2(1.6, 900), 2.5)
	ignited.emit()


func _process(_d: float) -> void:
	if lit:
		_beam.scale.x = 1.6 + sin(Time.get_ticks_msec() * 0.003) * 0.15
