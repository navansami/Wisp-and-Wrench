class_name Bloom
extends Node2D
## Plant life that wakes when the restoration wave reaches it.

var kind := "flowers_a"
var size := 90.0
var withered := ""          # optional sprite shown while dormant
var bloomed := false
var _plant: Sprite2D
var _dead: Sprite2D
var _base_scale := 1.0
var _sway := randf() * 10.0


func _ready() -> void:
	add_to_group("bloom")
	if withered != "":
		_dead = Art.prop(withered, size * 0.9)
		add_child(_dead)
	_plant = Art.prop(kind, size, false)
	_base_scale = _plant.scale.x
	_plant.scale = Vector2(_base_scale, 0.0)
	_plant.visible = false
	add_child(_plant)


func _process(delta: float) -> void:
	if not bloomed and Game.restore_at(global_position.x) > 0.55:
		bloom(false)
	if bloomed:
		_sway += delta
		_plant.skew = sin(_sway * 1.4) * 0.05


func bloom(instant: bool) -> void:
	bloomed = true
	_plant.visible = true
	if instant:
		_plant.scale = Vector2.ONE * _base_scale
		if _dead:
			_dead.visible = false
		return
	var t := create_tween().set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
	t.tween_interval(randf() * 0.5)
	t.tween_property(_plant, "scale", Vector2.ONE * _base_scale, 1.4)
	if _dead:
		create_tween().tween_property(_dead, "modulate:a", 0.0, 0.8)
	if randf() < 0.35:
		Sfx.play("bloom", -16, randf_range(0.9, 1.4))
