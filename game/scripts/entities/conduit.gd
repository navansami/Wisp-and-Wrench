class_name Conduit
extends Node2D
## A brass energy cable between devices. Lights up with a flowing pulse when powered.

var points: PackedVector2Array  # global points
var powered := false
var _line: Line2D
var _glow: Line2D
var _flow := 0.0
var _pulse := 0.0


func setup(pts: PackedVector2Array) -> Conduit:
	points = pts
	return self


func _ready() -> void:
	z_index = -2
	_line = Line2D.new()
	_line.points = points
	_line.width = 9
	_line.default_color = Color(0.42, 0.33, 0.2)
	_line.joint_mode = Line2D.LINE_JOINT_ROUND
	_line.begin_cap_mode = Line2D.LINE_CAP_ROUND
	_line.end_cap_mode = Line2D.LINE_CAP_ROUND
	_line.material = Art.restorable(0.6)
	add_child(_line)
	var core := Line2D.new()
	core.points = points
	core.width = 3
	core.default_color = Color(0.75, 0.6, 0.35)
	core.joint_mode = Line2D.LINE_JOINT_ROUND
	add_child(core)
	_glow = Line2D.new()
	_glow.points = points
	_glow.width = 18
	_glow.joint_mode = Line2D.LINE_JOINT_ROUND
	_glow.material = Art.add_material()
	_glow.texture_mode = Line2D.LINE_TEXTURE_STRETCH
	var g := Gradient.new()
	_glow.gradient = g
	_glow.modulate.a = 0.0
	add_child(_glow)


func set_powered(on: bool) -> void:
	if on == powered:
		return
	powered = on
	_flow = 0.0
	var t := create_tween()
	t.tween_property(_glow, "modulate:a", 1.0 if on else 0.0, 0.3)


func _process(delta: float) -> void:
	if not powered and _glow.modulate.a <= 0.01:
		return
	_flow = minf(_flow + delta * 1.2, 1.0)
	_pulse = fmod(_pulse + delta * 0.6, 1.0)
	var g := _glow.gradient
	# flowing energy: bright head travelling along the cable once, then a steady shimmer
	var c := Art.WISP_CYAN
	var offsets := PackedFloat32Array()
	var colors := PackedColorArray()
	for i in 12:
		var x := i / 11.0
		var lit := 1.0 if x <= _flow else 0.0
		var wave := 0.55 + 0.45 * sin((x - _pulse) * TAU * 3.0)
		offsets.append(x)
		colors.append(Color(c.r, c.g, c.b, 0.85 * lit * wave))
	g.offsets = offsets
	g.colors = colors
