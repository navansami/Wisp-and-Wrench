class_name Crate
extends CharacterBody2D
## Heavy crate Wrench can grab, push and pull, and stand on.

const W := 112.0
var interact_radius := 135.0
var prompt_height := 150.0
var _grabbed := false
var _sprite: Sprite2D
var _scrape := 0.0


func _ready() -> void:
	add_to_group("interactable")
	add_to_group("grabbable")
	collision_layer = 4
	collision_mask = 1 | 4
	_sprite = Art.prop("crate", W * 622.0 / 707.0)
	add_child(_sprite)
	var h := W * 622.0 / 707.0
	var shape := RectangleShape2D.new()
	shape.size = Vector2(W - 6, h - 4)
	var cs := CollisionShape2D.new()
	cs.shape = shape
	cs.position = Vector2(0, -h * 0.5 + 1)
	add_child(cs)


func can_interact(_w: Node) -> bool:
	return true


func interact(_w: Node) -> void:
	pass


func set_grabbed(on: bool) -> void:
	_grabbed = on
	var t := create_tween()
	t.tween_property(_sprite, "scale", _sprite.scale * (Vector2(1.03, 0.97) if on else Vector2(1, 1) / Vector2(1.03, 0.97)), 0.08)


## Called by Wrench before he moves, so the crate leads when pushed.
func push(vx: float, delta: float) -> void:
	var c := move_and_collide(Vector2(vx * delta, 0))
	if absf(vx) > 20 and c == null:
		_scrape -= delta
		if _scrape <= 0:
			_scrape = 0.32
			Sfx.play("scrape", -12, randf_range(0.85, 1.1))


func _physics_process(delta: float) -> void:
	velocity.x = 0
	# always press down a little so floor contact stays stable while resting
	velocity.y = minf(velocity.y + 2600 * delta, 1600) if not is_on_floor() else 60.0
	move_and_slide()
