class_name Gate
extends StaticBody2D
## Ancient gate that sinks into the ground when its power source is energised.

const HEIGHT := 330.0
var opened := false
var flag := ""
var _sprite: Sprite2D
var _shape: CollisionShape2D


func _ready() -> void:
	z_index = -1
	collision_layer = 1
	_sprite = Art.prop("gate", HEIGHT)
	add_child(_sprite)
	var r := RectangleShape2D.new()
	r.size = Vector2(120, HEIGHT)
	_shape = CollisionShape2D.new()
	_shape.shape = r
	_shape.position.y = -HEIGHT * 0.5
	add_child(_shape)
	if flag != "" and Game.has_flag(flag):
		_set_open_instant()


func connect_power(sock: WispSocket) -> void:
	sock.powered_changed.connect(func(on): if on: open())


func open() -> void:
	if opened:
		return
	opened = true
	if flag != "":
		Game.set_flag(flag)
	Sfx.play("rumble", 0)
	if Game.camera:
		Game.camera.call("shake", 10.0, 1.6)
	var dust := Art.sparks(Color(0.8, 0.75, 0.65), 40, 60, 160)
	dust.gravity = Vector2(0, -30)
	dust.position = Vector2(0, -10)
	add_child(dust)
	dust.emitting = true
	var t := create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	t.tween_interval(0.4)
	t.tween_property(_sprite, "position:y", HEIGHT + 20, 2.2)
	t.tween_callback(func(): _shape.set_deferred("disabled", true))


func _set_open_instant() -> void:
	opened = true
	_sprite.position.y = HEIGHT + 20
	_shape.disabled = true
