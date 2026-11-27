class_name MechBridge
extends StaticBody2D
## Folding mechanical bridge. Origin = far anchor (right side). Deploys leftwards to `span`.

signal deployed

var span := 700.0
var deck_y := 0.0
var _planks: Array[Sprite2D] = []
var _shapes: Array[CollisionShape2D] = []
var is_deployed := false
const PLANK_W := 150.0


func _ready() -> void:
	collision_layer = 1
	var n := ceili(span / (PLANK_W - 8))
	var tex := Art.tex("bridge_plank")
	var s := PLANK_W / tex.get_width()
	var ph := tex.get_height() * s
	for i in n:
		var p := Sprite2D.new()
		p.texture = tex
		p.scale = Vector2.ONE * s
		p.material = Art.restorable()
		p.position = _stow_pos(i)
		p.rotation = -PI * 0.5
		p.modulate = Color(0.85, 0.85, 0.85)
		add_child(p)
		_planks.append(p)
		var r := RectangleShape2D.new()
		r.size = Vector2(PLANK_W, 18)
		var cs := CollisionShape2D.new()
		cs.shape = r
		cs.position = Vector2(-(i + 0.5) * (span / n), deck_y + 6)
		cs.disabled = true
		cs.one_way_collision = false
		add_child(cs)
		_shapes.append(cs)
	# little end-lanterns along the deck
	for i in range(1, n, 2):
		var g := Art.glow(Art.WISP_CYAN, 50, 0.9)
		g.position = Vector2(-(i + 0.5) * (span / n), deck_y - 26)
		g.modulate.a = 0.0
		g.name = "glow_%d" % i
		add_child(g)
	if ph < 0:
		pass


func _stow_pos(i: int) -> Vector2:
	return Vector2(18 + i * 4, deck_y + 40 - i * 6)


func deploy(instant := false) -> void:
	if is_deployed:
		return
	is_deployed = true
	var n := _planks.size()
	var step := span / n
	for i in n:
		var p := _planks[i]
		var final := Vector2(-(i + 0.5) * step, deck_y)
		if instant:
			p.position = final
			p.rotation = 0
			p.modulate = Color.WHITE
		else:
			var t := create_tween().set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
			t.tween_interval(0.35 + i * 0.22)
			t.tween_callback(func(): Sfx.play("plank", -4, 0.9 + i * 0.03))
			t.set_parallel()
			t.tween_property(p, "position", final, 0.55)
			t.tween_property(p, "rotation", 0.0, 0.55)
			t.tween_property(p, "modulate", Color.WHITE, 0.55)
	var total := 0.35 + n * 0.22 + 0.55
	for c in _shapes:
		if instant:
			c.disabled = false
	for ch in get_children():
		if ch is Sprite2D and String(ch.name).begins_with("glow_"):
			if instant:
				ch.modulate.a = 1.0
			else:
				var gt := create_tween()
				gt.tween_interval(total + 0.2)
				gt.tween_property(ch, "modulate:a", 1.0, 0.5)
	if instant:
		deployed.emit()
		return
	Sfx.play("machine", -2)
	get_tree().create_timer(total).timeout.connect(func():
		for c in _shapes:
			c.disabled = false
		deployed.emit())
