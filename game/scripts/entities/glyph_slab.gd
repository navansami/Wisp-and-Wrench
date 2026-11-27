class_name GlyphSlab
extends StaticBody2D
## Ancient light-bridge slab: only solid while Wisp's light touches it.

const W := 250.0
var reveal := 0.0
var solid := false
var _sprite: Sprite2D
var _shape: CollisionShape2D
var _base_y := 0.0
var _t := randf() * 10.0
var _mat: ShaderMaterial


func _ready() -> void:
	collision_layer = 1
	_base_y = position.y
	_sprite = Sprite2D.new()
	_sprite.texture = Art.tex("glyph_slab")
	var s := W / _sprite.texture.get_width()
	_sprite.scale = Vector2.ONE * s
	_sprite.position.y = _sprite.texture.get_height() * s * 0.5 - 8
	_mat = ShaderMaterial.new()
	_mat.shader = load("res://shaders/glyph.gdshader")
	_sprite.material = _mat
	add_child(_sprite)
	var r := RectangleShape2D.new()
	r.size = Vector2(W - 20, 22)
	_shape = CollisionShape2D.new()
	_shape.shape = r
	_shape.position.y = 4
	_shape.one_way_collision = true
	_shape.disabled = true
	add_child(_shape)


func _physics_process(delta: float) -> void:
	_t += delta
	var target := 0.0
	if Game.wisp:
		target = Game.wisp.call("light_at", global_position)
	reveal = move_toward(reveal, target, delta * (3.0 if target > reveal else 0.35))
	_mat.set_shader_parameter("reveal", reveal)
	var now_solid := reveal > 0.55
	if now_solid != solid:
		solid = now_solid
		_shape.set_deferred("disabled", not solid)
		if solid:
			Sfx.play("glyph_on", -10, randf_range(0.95, 1.1))
	position.y = _base_y + sin(_t * 1.1) * 4.0 * (1.0 - reveal)
