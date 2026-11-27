class_name Trigger
extends Area2D
## Fires `callback` once when Wrench enters the rect.

var callback: Callable
var once := true
var _fired := false


func setup(rect: Rect2, cb: Callable) -> Trigger:
	position = rect.get_center()
	var r := RectangleShape2D.new()
	r.size = rect.size
	var cs := CollisionShape2D.new()
	cs.shape = r
	add_child(cs)
	callback = cb
	return self


func _ready() -> void:
	collision_layer = 0
	collision_mask = 2
	body_entered.connect(func(b):
		if b.is_in_group("wrench") and not (once and _fired):
			_fired = true
			callback.call())
