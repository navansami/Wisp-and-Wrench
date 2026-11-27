class_name Valve
extends Interactable
## Brass valve wheel. Hold interact to turn it.

signal turned

var is_turned := false
var _wheel: Sprite2D


func _ready() -> void:
	super()
	hold_time = 2.0
	interact_radius = 120.0
	prompt_height = 180.0
	_wheel = Art.prop("valve_crank", 110)
	add_child(_wheel)


func can_interact(_w: Node) -> bool:
	return not is_turned


func _process(delta: float) -> void:
	var w: Node = Game.wrench
	if w and w.get("hold_target") == self:
		_wheel.skew = sin(Time.get_ticks_msec() * 0.02) * 0.06
		_wheel.rotation = sin(Time.get_ticks_msec() * 0.01) * 0.05
	else:
		_wheel.skew = lerpf(_wheel.skew, 0.0, delta * 8)
		_wheel.rotation = lerpf(_wheel.rotation, 0.0, delta * 8)


func interact(w: Node) -> void:
	if is_turned:
		return
	is_turned = true
	Sfx.play("valve", 0)
	turned.emit()
	super.interact(w)
