class_name Lantern
extends Interactable
## A lantern post. The "story" lantern needs a gear; decorative ones light when restored.

signal repaired

const HEIGHT := 340.0
@export var story := false      # the Forgotten Lantern puzzle
var lit := false
var _head: Vector2
var _glow: Sprite2D
var _light: PointLight2D
var _flame: Sprite2D


func _ready() -> void:
	super()
	prompt_height = 200.0
	interact_radius = 130.0
	var s := Art.prop("lantern", HEIGHT)
	add_child(s)
	_head = Vector2(-2, -HEIGHT * 0.875)
	_flame = Art.glow(Color(1.0, 0.75, 0.4), 22, 1.6)
	_flame.position = _head
	add_child(_flame)
	_glow = Art.glow(Art.SUN_GOLD, 150, 0.7)
	_glow.position = _head
	add_child(_glow)
	_light = Art.light(Art.SUN_GOLD, 420, 0.0)
	_light.position = _head
	add_child(_light)
	_flame.modulate.a = 0.0
	_glow.modulate.a = 0.0
	if not story:
		remove_from_group("interactable")
	elif Game.has_flag("lantern_fixed"):
		set_lit(true, true)


func can_interact(_w: Node) -> bool:
	return story and not lit


func _process(_d: float) -> void:
	if story:
		hold_time = 1.8 if Game.has_gear else 0.0
	elif not lit and Game.restore_at(global_position.x) > 0.7:
		set_lit(true)
	if lit:
		var f := 0.92 + sin(Time.get_ticks_msec() * 0.011) * 0.04 + randf() * 0.04
		_flame.modulate.a = f
		_light.energy = 1.0 * f


func interact(w: Node) -> void:
	if not story or lit:
		return
	if not Game.has_gear:
		Sfx.play("clunk", -4)
		Game.hint("The lantern's mechanism is missing a gear.", 3.5)
		return
	Game.has_gear = false
	var sp := Art.sparks(Art.SUN_GOLD, 34)
	sp.position = _head
	add_child(sp)
	sp.emitting = true
	Sfx.play("repair", 0)
	set_lit(true)
	repaired.emit()
	super.interact(w)


func set_lit(on: bool, instant := false) -> void:
	lit = on
	if instant:
		_glow.modulate.a = 1.0
		_flame.modulate.a = 1.0
		_light.energy = 1.0
		return
	var t := create_tween()
	# warm-up flicker
	for a in [0.6, 0.1, 0.8, 0.3, 1.0]:
		t.tween_property(_glow, "modulate:a", a, 0.09)
	if not story:
		Sfx.play("lamp", -14, randf_range(0.9, 1.2))
