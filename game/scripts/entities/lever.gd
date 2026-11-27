class_name Lever
extends Interactable
## Mechanical lever. Needs its power source energised to actually do anything.

signal pulled

var power: WispSocket
var conduit: Conduit
var done := false
var _handle: Sprite2D
var _base: Sprite2D


func _ready() -> void:
	super()
	interact_radius = 120.0
	prompt_height = 190.0
	_handle = Sprite2D.new()
	_handle.texture = Art.tex("lever_handle")
	var hs := 120.0 / _handle.texture.get_height()
	_handle.scale = Vector2.ONE * hs
	_handle.offset = Vector2(0, -_handle.texture.get_height() * 0.5 + 40)
	_handle.position = Vector2(0, -52)
	_handle.rotation = -0.55
	_handle.material = Art.restorable(0.8)
	add_child(_handle)
	_base = Art.prop("lever_base", 70)
	add_child(_base)
	if power:
		power.powered_changed.connect(func(on): if conduit: conduit.set_powered(on))


func can_interact(_w: Node) -> bool:
	return not done


func interact(w: Node) -> void:
	if done:
		return
	var t := create_tween().set_trans(Tween.TRANS_BACK)
	if power == null or power.powered:
		done = true
		Sfx.play("lever", 0)
		t.tween_property(_handle, "rotation", 0.55, 0.45)
		t.tween_callback(func(): pulled.emit())
		super.interact(w)
	else:
		Sfx.play("lever_fail", -2)
		t.tween_property(_handle, "rotation", 0.0, 0.2)
		t.tween_property(_handle, "rotation", -0.55, 0.35)
		var sp := Art.sparks(Color(0.6, 0.6, 0.6), 10, 120, 140)
		sp.position = Vector2(0, -60)
		add_child(sp)
		sp.emitting = true
		Game.hint("It moves... but nothing has power. Perhaps Wisp could help.", 4.0)


func set_done_instant() -> void:
	done = true
	_handle.rotation = 0.55
