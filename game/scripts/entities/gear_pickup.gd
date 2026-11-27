extends Area2D
## The lantern's missing gear. Walk into it to pick it up.

var _t := 0.0
var _sprite: Sprite2D
var _glow: Sprite2D
var taken := false


func _ready() -> void:
	collision_layer = 0
	collision_mask = 2
	var c := CircleShape2D.new()
	c.radius = 50
	var cs := CollisionShape2D.new()
	cs.shape = c
	add_child(cs)
	_glow = Art.glow(Art.SUN_GOLD, 70, 0.5)
	add_child(_glow)
	_sprite = Sprite2D.new()
	_sprite.texture = Art.tex("gear")
	_sprite.scale = Vector2.ONE * (54.0 / _sprite.texture.get_height())
	add_child(_sprite)
	body_entered.connect(_on_body)
	if Game.has_gear or Game.has_flag("lantern_fixed"):
		queue_free()


func _process(delta: float) -> void:
	_t += delta
	_sprite.position.y = sin(_t * 2.2) * 6
	_sprite.rotation += delta * 0.6
	_glow.modulate.a = 0.6 + sin(_t * 3.0) * 0.3


func _on_body(b: Node) -> void:
	if taken or not b.is_in_group("wrench"):
		return
	taken = true
	Game.has_gear = true
	Game.save_game()
	Sfx.play("pickup", -2)
	var burst := Art.sparks(Art.SUN_GOLD, 26)
	burst.global_position = global_position
	get_parent().add_child(burst)
	burst.emitting = true
	var t := create_tween().set_parallel()
	t.tween_property(self, "global_position", b.global_position + Vector2(-40, -80), 0.35)
	t.tween_property(self, "scale", Vector2.ONE * 0.3, 0.35)
	t.chain().tween_callback(queue_free)
	Game.hint("A brass gear! It might fit something nearby.", 3.5)
