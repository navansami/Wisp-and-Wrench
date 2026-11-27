class_name GameCamera
extends Camera2D
## Smooth follow camera with look-ahead, cinematic focus and shake.

var target: Node2D
var focus_point := Vector2.INF
var _shake := 0.0
var _shake_time := 0.0
var _look := 0.0
var base_zoom := 1.0


func _ready() -> void:
	position_smoothing_enabled = false
	_update_base_zoom()
	get_viewport().size_changed.connect(_update_base_zoom)
	zoom = Vector2.ONE * base_zoom


func _update_base_zoom() -> void:
	# keep roughly 1080 world px of height visible; a bit closer on small phones
	var h := get_viewport_rect().size.y
	base_zoom = clampf(h / 1080.0, 0.85, 1.3)
	if Game.is_touch:
		base_zoom *= 1.1


func focus(p: Vector2, zoom_mul := 1.0) -> void:
	focus_point = p
	_zoom_to(base_zoom * zoom_mul)


func release_focus() -> void:
	focus_point = Vector2.INF
	_zoom_to(base_zoom)


func _zoom_to(z: float) -> void:
	var t := create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	t.tween_property(self, "zoom", Vector2.ONE * z, 1.6)


func shake(amount: float, time: float) -> void:
	_shake = amount
	_shake_time = time


func snap() -> void:
	if target:
		global_position = target.global_position + Vector2(0, -310)


func _process(delta: float) -> void:
	var goal := global_position
	if focus_point != Vector2.INF:
		goal = focus_point
	elif target:
		var vx: float = target.get("velocity").x if target.get("velocity") != null else 0.0
		_look = lerpf(_look, clampf(vx * 0.6, -220, 220), minf(delta * 1.5, 1.0))
		goal = target.global_position + Vector2(_look, -310)
		# let Wisp pull the frame a little when it's far away
		if Game.wisp and Game.wisp.visible:
			var off: Vector2 = Game.wisp.global_position - target.global_position
			goal += off.limit_length(900) * 0.3
	global_position = global_position.lerp(goal, minf(delta * (2.2 if focus_point != Vector2.INF else 3.5), 1.0))
	if _shake_time > 0:
		_shake_time -= delta
		var a := _shake * clampf(_shake_time, 0, 1)
		offset = Vector2(randf_range(-a, a), randf_range(-a, a))
	else:
		offset = Vector2.ZERO
