class_name Lift
extends AnimatableBody2D
## Mechanical lift. Rises while its deck node is powered; locks at the top.

signal arrived

const W := 240.0
var rise := 600.0
var socket: PowerNode
var at_top := false
var _start_y := 0.0
var _chains: Array[Line2D] = []
var _moving := false
var _anchor_y := 0.0


func _ready() -> void:
	sync_to_physics = true
	collision_layer = 1
	_start_y = position.y
	_anchor_y = -rise - 300
	var tex := Art.tex("lift_platform")
	var s := W / tex.get_width()
	var spr := Sprite2D.new()
	spr.texture = tex
	spr.scale = Vector2.ONE * s
	# deck surface ~ 72% down the art
	spr.position = Vector2(0, -tex.get_height() * s * 0.72 + tex.get_height() * s * 0.5)
	spr.material = Art.restorable()
	add_child(spr)
	var r := RectangleShape2D.new()
	r.size = Vector2(W - 30, 20)
	var cs := CollisionShape2D.new()
	cs.shape = r
	cs.position = Vector2(0, 10)
	add_child(cs)
	for x in [-W * 0.42, W * 0.42]:
		var l := Line2D.new()
		l.width = 5
		l.default_color = Color(0.35, 0.3, 0.25)
		l.points = PackedVector2Array([Vector2(x, -40), Vector2(x, _anchor_y)])
		l.z_index = -1
		add_child(l)
		_chains.append(l)
	socket = PowerNode.new()
	socket.position = Vector2(70, -110)
	add_child(socket)
	socket.scale = Vector2.ONE * 0.7


func _on_power(_on: bool) -> void:
	pass


func _wrench_on_deck() -> bool:
	var w := Game.wrench as CharacterBody2D
	if w == null or not w.is_on_floor():
		return false
	var d := w.global_position - global_position
	return absf(d.x) < W * 0.5 and absf(d.y) < 40


func _move_to(y: float, up: bool) -> void:
	_moving = true
	Sfx.play("machine", -2)
	Sfx.play("chain", -4)
	var t := create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	t.set_process_mode(Tween.TWEEN_PROCESS_PHYSICS)
	t.tween_property(self, "position:y", y, 4.0 if up else 3.0)
	t.tween_callback(func():
		_moving = false
		at_top = up
		if up:
			arrived.emit())


var _hinted := false


func set_top_instant() -> void:
	at_top = true
	position.y = _start_y - rise


func _process(_d: float) -> void:
	if not _moving:
		var on_deck := _wrench_on_deck()
		if not at_top and socket.powered:
			if on_deck:
				_move_to(_start_y - rise, true)
			elif not _hinted:
				_hinted = true
				Game.hint("The lift hums with power. Hop aboard!", 3.5)
		elif at_top and Game.wrench and Game.wrench.global_position.y > _start_y - 120 and not on_deck:
			_move_to(_start_y, false)   # Wrench is below: come back down for him
	var top := _start_y - rise - 300 - position.y
	for l in _chains:
		l.set_point_position(1, Vector2(l.points[0].x, top))
