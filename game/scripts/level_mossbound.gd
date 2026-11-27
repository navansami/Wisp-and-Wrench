class_name LevelMossbound
extends Node2D
## Chapter One — Mossbound Steps. Built from data in code.
## Beats: Awakening → Forgotten Lantern → Meeting Wisp → Broken Bridge → Sleeping Garden → First Beacon.

const GROUND_Y := -90.0
const DEEP := 1700.0

var hud: Hud
var cam: GameCamera
var wrench: Wrench
var wisp: Wisp
var world: Node2D           # terrain + props
var fx: Node2D

# story objects
var gear: Node2D
var lantern: Lantern
var gate: Gate
var gate_node: PowerNode
var lever: Lever
var bridge: MechBridge
var bridge_node: PowerNode
var fountain: Fountain
var valve: Valve
var pump: PowerNode
var lift: Lift
var beacon: Beacon
var _fireflies: Array[CPUParticles2D] = []
var _godrays: ColorRect


func _ready() -> void:
	Game.level = self
	_build_background()
	world = Node2D.new()
	add_child(world)
	_build_terrain()
	_build_decor()
	_build_puzzles()
	wrench = Wrench.new()
	add_child(wrench)
	wisp = Wisp.new()
	add_child(wisp)
	Game.wrench = wrench
	Game.wisp = wisp
	fx = Node2D.new()
	fx.z_index = 30
	add_child(fx)
	_build_foreground()
	_build_triggers()
	cam = GameCamera.new()
	cam.target = wrench
	cam.limit_left = -200
	cam.limit_right = 11850
	cam.limit_bottom = 700
	add_child(cam)
	cam.make_current()
	Game.camera = cam
	_build_screen_fx()


# ================================================================= background

func _parallax(scroll: float, z: int) -> Parallax2D:
	var p := Parallax2D.new()
	p.scroll_scale = Vector2(scroll, scroll * 0.6)
	p.z_index = z
	p.ignore_camera_scroll = false
	add_child(p)
	return p


func _layer_sprite(p: Parallax2D, id: String, height: float, y_bottom: float, repeat_gap := 0.0, mat_strength := 1.0) -> void:
	var tex := Art.tex(id)
	var s := height / tex.get_height()
	var w := tex.get_width() * s
	p.repeat_size = Vector2(w + repeat_gap, 0)
	p.repeat_times = 4
	var spr := Sprite2D.new()
	spr.texture = tex
	spr.scale = Vector2.ONE * s
	spr.centered = false
	spr.position = Vector2(0, y_bottom - height)
	spr.material = Art.restorable(mat_strength, true)
	p.add_child(spr)


func _haze(p: Parallax2D, y_top: float, height: float, color: Color) -> void:
	var g := Gradient.new()
	g.set_color(0, Color(color.r, color.g, color.b, 0.0))
	g.set_color(1, Color(color.r, color.g, color.b, 0.0))
	g.add_point(0.6, color)
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.width = 4
	gt.height = 128
	gt.fill_from = Vector2(0, 0)
	gt.fill_to = Vector2(0, 1)
	var spr := Sprite2D.new()
	spr.texture = gt
	spr.centered = false
	spr.position = Vector2(0, y_top)
	spr.scale = Vector2((p.repeat_size.x + 2.0) / 4.0, height / 128.0)
	p.add_child(spr)


func _build_background() -> void:
	var sky := _parallax(0.04, -100)
	var stex := Art.tex("bg_mossbound_sky")
	var ss := 2200.0 / stex.get_height()
	sky.repeat_size = Vector2(stex.get_width() * ss, 0)
	sky.repeat_times = 3
	var spr := Sprite2D.new()
	spr.texture = stex
	spr.scale = Vector2.ONE * ss
	spr.centered = false
	spr.position = Vector2(-200, -1250)
	spr.material = Art.restorable(0.45, true)
	sky.add_child(spr)
	# cloud floor: the sky mirrored downward so there's never an edge below
	var floor_spr := spr.duplicate() as Sprite2D
	floor_spr.flip_v = true
	floor_spr.position.y = spr.position.y + stex.get_height() * ss
	sky.add_child(floor_spr)

	var far := _parallax(0.12, -90)
	_layer_sprite(far, "layer_far_islands", 520, -330, 300, 0.6)
	_haze(far, -200, 500, Color(0.95, 0.9, 0.78, 0.35))

	var mid1 := _parallax(0.3, -80)
	_layer_sprite(mid1, "layer_mid_ruins", 520, 330, 500, 0.85)
	_haze(mid1, 60, 400, Color(0.9, 0.88, 0.8, 0.35))

	var mid2 := _parallax(0.5, -70)
	_layer_sprite(mid2, "layer_mid_machines", 600, 380, 1400, 1.0)
	_haze(mid2, 150, 400, Color(0.82, 0.84, 0.8, 0.3))


# ================================================================= terrain

## Contours: list of top-surface points (left→right). Closed downward to DEEP.
func _terrain_contours() -> Array:
	var G := GROUND_Y
	return [
		# Awakening + Forgotten Lantern (with the gear ledge)
		{"tex": "tex_stone_moss", "pts": [
			Vector2(-500, -1300), Vector2(-150, -1300), Vector2(-120, -700), Vector2(-90, -260),
			Vector2(-40, -60), Vector2(60, 0), Vector2(1250, 0), Vector2(1500, -50), Vector2(1700, G),
			Vector2(2700, G), Vector2(2712, -320), Vector2(3240, -320), Vector2(3252, G),
			Vector2(3920, G), Vector2(3960, 200), Vector2(3990, DEEP)]},
		# Far side of the glyph pit → gate → bridge's near cliff
		{"tex": "tex_stone_moss", "pts": [
			Vector2(4880, DEEP), Vector2(4910, 200), Vector2(4950, G),
			Vector2(5900, G), Vector2(5930, 160), Vector2(5960, DEEP)]},
		# Garden side of the chasm → garden → beacon plateau
		{"tex": "tex_stone_moss", "pts": [
			Vector2(6560, DEEP), Vector2(6575, 160), Vector2(6600, G), Vector2(7000, G),
			Vector2(7400, -110), Vector2(8200, -110), Vector2(8600, G), Vector2(9960, G),
			Vector2(9975, -700), Vector2(11600, -700), Vector2(11620, -1500), Vector2(12100, -1500)]},
	]


func _build_terrain() -> void:
	for c in _terrain_contours():
		var top: Array = c.pts
		var poly := PackedVector2Array(top)
		if top[-1].y < DEEP:
			poly.append(Vector2(top[-1].x, DEEP))
		if top[0].y < DEEP:
			poly.append(Vector2(top[0].x, DEEP))
		var body := StaticBody2D.new()
		body.collision_layer = 1
		body.add_to_group("ground")
		var cp := CollisionPolygon2D.new()
		cp.polygon = poly
		body.add_child(cp)
		world.add_child(body)

		var vis := Polygon2D.new()
		vis.polygon = poly
		vis.texture = Art.tex(c.tex)
		vis.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
		vis.texture_scale = Vector2.ONE * 1.6
		var cols := PackedColorArray()
		for p in poly:
			var depth := clampf((p.y - _surface_y(top, p.x)) / 900.0, 0.0, 1.0)
			cols.append(Color(1.05, 1.02, 0.98).lerp(Color(0.3, 0.32, 0.36), depth))
		vis.vertex_colors = cols
		vis.material = Art.restorable()
		vis.z_index = 1
		world.add_child(vis)

		# stone lip along walls & moss/grass along walkable tops
		for i in top.size() - 1:
			var a: Vector2 = top[i]
			var b: Vector2 = top[i + 1]
			var d := b - a
			if absf(d.x) < 1.0 or absf(d.y / d.x) > 1.2:
				_wall_face(a, b)
			else:
				_grass(a, b)


func _surface_y(top: Array, x: float) -> float:
	var y := -INF
	for i in top.size() - 1:
		var a: Vector2 = top[i]
		var b: Vector2 = top[i + 1]
		if x >= minf(a.x, b.x) and x <= maxf(a.x, b.x) and absf(b.x - a.x) > 0.1:
			y = maxf(y, lerpf(a.y, b.y, (x - a.x) / (b.x - a.x)))
	return y if y > -INF else 0.0


func _grass(a: Vector2, b: Vector2) -> void:
	var band := Line2D.new()
	band.points = PackedVector2Array([a + Vector2(-6, 52), b + Vector2(6, 52)])
	band.width = 104
	band.texture = Art.tex("tex_stone_moss")
	band.texture_mode = Line2D.LINE_TEXTURE_TILE
	band.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	var bg := Gradient.new()
	bg.set_color(0, Color(1, 1, 1, 1))
	bg.set_color(1, Color(1, 1, 1, 1))
	band.gradient = bg
	band.modulate = Color(0.95, 0.95, 0.95)
	band.material = Art.restorable()
	band.z_index = 2
	world.add_child(band)
	var l := Line2D.new()
	l.points = PackedVector2Array([a + Vector2(-10, -6), b + Vector2(10, -6)])
	l.width = 58
	l.texture = Art.tex("grass_edge")
	l.texture_mode = Line2D.LINE_TEXTURE_TILE
	l.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	l.material = Art.restorable()
	l.z_index = 3
	world.add_child(l)


func _wall_face(a: Vector2, b: Vector2) -> void:
	var l := Line2D.new()
	l.points = PackedVector2Array([a, b])
	l.width = 46
	l.texture = Art.tex("tex_stone_moss")
	l.texture_mode = Line2D.LINE_TEXTURE_TILE
	l.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	l.material = Art.restorable()
	l.z_index = 2
	world.add_child(l)


# ================================================================= decor

func _place(id: String, x: float, y: float, h: float, z := -1, flip := false, tint := Color.WHITE) -> Sprite2D:
	var s := Art.prop(id, h)
	s.position = Vector2(x, y)
	s.z_index = z
	s.flip_h = flip
	s.modulate = tint
	world.add_child(s)
	return s


func _bloom(x: float, y: float, kind := "flowers_a", size := 90.0, withered := "") -> void:
	var b := Bloom.new()
	b.kind = kind
	b.size = size
	b.withered = withered
	b.position = Vector2(x, y + 6)
	b.z_index = 4
	world.add_child(b)


func _lamp(x: float, y: float) -> void:
	var l := Lantern.new()
	l.position = Vector2(x, y)
	l.z_index = -1
	l.scale = Vector2.ONE * 0.75
	world.add_child(l)


func _build_decor() -> void:
	var G := GROUND_Y
	var back := Color(0.78, 0.8, 0.82)
	# Awakening
	_place("sleeping_alcove", 240, 4, 260, -1)
	_place("tree_old", -10, 4, 560, -2, false, back)
	_place("rock_moss", 620, 6, 90, 4)
	_place("pillar_broken", 900, 4, 380, -2, false, back)
	_place("tree_old", 1350, -20, 620, -3, true, back)
	_bloom(480, 0, "flowers_a", 70, "bush_withered")
	_bloom(1120, 0, "flowers_b", 90)
	_lamp(1600, -70)
	# Forgotten Lantern
	_place("pillar_broken", 2000, G, 420, -2, true, back)
	_place("rock_moss", 2560, G + 4, 110, 4)
	_place("pillar_broken", 2850, -320, 300, -2, false, back)
	_place("tree_old", 3150, -316, 420, -3, false, back)
	_bloom(2950, -320, "flowers_a", 60)
	_bloom(3450, G, "flowers_a", 80, "bush_withered")
	_bloom(3820, G, "flowers_b", 80)
	# Glyph hall
	for x in [3880, 4960]:
		_place("pillar_broken", x, G + 4, 520, -2, x > 4000, back)
	# Gate approach & bridge
	_place("rock_moss", 5320, G + 4, 90, 4)
	_lamp(5500, G)
	_place("tree_old", 5620, G, 560, -3, true, back)
	_place("bridge_tower", 5830, G + 6, 300, -1, true)
	_bloom(5400, G, "flowers_a", 70, "bush_withered")
	# Garden
	_place("bridge_tower", 6660, G + 6, 300, -1)
	_place("pillar_broken", 6950, G, 460, -2, false, back)
	_lamp(7300, -110)
	_lamp(8100, -110)
	_place("tree_old", 8400, -60, 640, -3, true, back)
	_place("pillar_broken", 8230, -110, 340, -1)   # hides the pump
	for i in 14:
		var x := 6750.0 + i * 190.0 + randf_range(-40, 40)
		var y := _surface_y(_terrain_contours()[2].pts, x)
		var k := "flowers_b" if i % 3 == 0 else "flowers_a"
		_bloom(x, y, k, randf_range(60, 100), "bush_withered" if i % 2 == 0 else "")
	# Beacon approach
	_place("rock_moss", 9200, G + 4, 120, 4)
	_place("tree_old", 9450, G, 600, -3, false, back)
	_lamp(9600, G)
	_place("pillar_broken", 10300, -700, 360, -2, false, back)
	_place("tree_old", 11300, -700, 600, -3, true, back)
	for i in 8:
		_bloom(10100 + i * 180 + randf_range(-30, 30), -700, "flowers_a" if i % 2 else "flowers_b", randf_range(60, 95))

	# fireflies that only appear in restored land
	for x in [1000.0, 3400.0, 6200.0, 7700.0, 9300.0, 10800.0]:
		var f := CPUParticles2D.new()
		f.position = Vector2(x, -250)
		f.amount = 26
		f.lifetime = 6.0
		f.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
		f.emission_rect_extents = Vector2(700, 220)
		f.gravity = Vector2(0, -6)
		f.initial_velocity_min = 4
		f.initial_velocity_max = 18
		f.spread = 180
		f.scale_amount_min = 2.5
		f.scale_amount_max = 5
		f.texture = Art.glow_texture(32, 1.5)
		f.material = Art.add_material()
		var ramp := Gradient.new()
		ramp.set_color(0, Color(1.4, 1.3, 0.6, 0))
		ramp.add_point(0.3, Color(1.4, 1.3, 0.6, 1))
		ramp.add_point(0.7, Color(1.2, 1.4, 0.8, 0.8))
		ramp.set_color(ramp.get_point_count() - 1, Color(1, 1, 0.6, 0))
		f.color_ramp = ramp
		f.z_index = 6
		f.modulate.a = 0.0
		world.add_child(f)
		_fireflies.append(f)


# ================================================================= puzzles

func _build_puzzles() -> void:
	var G := GROUND_Y
	# --- Forgotten Lantern: push crate to the ledge, take the gear, fix the lantern
	var crate := Crate.new()
	crate.position = Vector2(2250, G)
	world.add_child(crate)
	gear = preload("res://scripts/entities/gear_pickup.gd").new()
	gear.position = Vector2(3060, -390)
	world.add_child(gear)
	lantern = Lantern.new()
	lantern.story = true
	lantern.position = Vector2(3620, G)
	world.add_child(lantern)
	lantern.repaired.connect(_on_lantern_repaired)

	# --- Glyph pit
	for p in [Vector2(4140, -40), Vector2(4430, -130), Vector2(4720, -60)]:
		var s := GlyphSlab.new()
		s.position = p
		world.add_child(s)

	# --- Gate powered by an out-of-reach node atop the column
	_place("pillar_broken", 5160, G + 4, 420, -2)
	gate_node = PowerNode.new()
	gate_node.position = Vector2(5160, G - 400 - PowerNode.HEIGHT * 0.78)
	gate_node.latch = true
	world.add_child(gate_node)
	gate = Gate.new()
	gate.flag = "gate_open"
	gate.position = Vector2(5420, G)
	world.add_child(gate)
	gate.connect_power(gate_node)
	var gc := Conduit.new().setup(PackedVector2Array([Vector2(5160, -330), Vector2(5240, -300), Vector2(5330, -200), Vector2(5380, -110)]))
	world.add_child(gc)
	gate_node.powered_changed.connect(func(on): gc.set_powered(on))

	# --- Broken Bridge
	bridge_node = PowerNode.new()
	bridge_node.position = Vector2(6820, G - PowerNode.HEIGHT * 0.78)
	bridge_node.latch = false
	world.add_child(bridge_node)
	var bc := Conduit.new().setup(PackedVector2Array([
		Vector2(6820, G - 30), Vector2(6700, G + 30), Vector2(6600, 140), Vector2(6420, 260),
		Vector2(6250, 290), Vector2(6080, 260), Vector2(5920, 140), Vector2(5840, G + 30), Vector2(5760, G - 20)]))
	world.add_child(bc)
	lever = Lever.new()
	lever.power = bridge_node
	lever.conduit = bc
	lever.position = Vector2(5760, G)
	world.add_child(lever)
	lever.pulled.connect(_on_lever_pulled)
	bridge = MechBridge.new()
	bridge.span = 700
	bridge.position = Vector2(6600, G)
	world.add_child(bridge)

	# --- Sleeping Garden: valve + pump reached by conduit
	valve = Valve.new()
	valve.position = Vector2(7480, -110)
	world.add_child(valve)
	pump = PowerNode.new()
	pump.direct = false
	pump.position = Vector2(8320, -110 - PowerNode.HEIGHT * 0.78)
	world.add_child(pump)
	var inlet := ConduitInlet.new()
	inlet.position = Vector2(7120, -150)
	var path := PackedVector2Array([Vector2(7120, -150), Vector2(7120, 60), Vector2(7700, 90), Vector2(8320, 60), Vector2(8320, pump.position.y)])
	inlet.path = path
	inlet.end_socket = pump
	world.add_child(inlet)
	var pipe := Conduit.new().setup(path)
	world.add_child(pipe)
	pump.powered_changed.connect(func(on): pipe.set_powered(on))
	var stub := Line2D.new()
	stub.points = PackedVector2Array([Vector2(7120, -150), Vector2(7120, -40)])
	stub.width = 22
	stub.default_color = Color(0.55, 0.42, 0.24)
	stub.material = Art.restorable(0.6)
	stub.z_index = 0
	world.add_child(stub)
	fountain = Fountain.new()
	fountain.valve = valve
	fountain.pump = pump
	fountain.position = Vector2(7780, -110)
	world.add_child(fountain)
	fountain.flowing.connect(_on_fountain)

	# --- First Beacon: lift to the plateau, then light the tower
	lift = Lift.new()
	lift.rise = 610
	lift.position = Vector2(9830, G)
	world.add_child(lift)
	lift.arrived.connect(func():
		Game.set_flag("lift_up")
		Game.checkpoint = Vector2(10100, -700))
	beacon = Beacon.new()
	beacon.position = Vector2(10800, -700)
	world.add_child(beacon)
	beacon.ignited.connect(_on_beacon)


# ================================================================= foreground & screen fx

func _build_foreground() -> void:
	var fg := _parallax(1.25, 40)
	var tex := Art.tex("fg_ferns")
	var h := 320.0
	var s := h / tex.get_height()
	fg.repeat_size = Vector2(2600, 0)
	fg.repeat_times = 3
	for i in 3:
		var spr := Sprite2D.new()
		spr.texture = tex
		spr.scale = Vector2.ONE * s * randf_range(0.85, 1.2)
		spr.centered = false
		spr.flip_h = i % 2 == 1
		spr.position = Vector2(i * 900 + randf_range(0, 200), 560 - h)
		spr.modulate = Color(0.32, 0.38, 0.36)
		spr.material = Art.restorable(0.7, true)
		fg.add_child(spr)


func _build_screen_fx() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 5
	add_child(layer)
	_godrays = ColorRect.new()
	_godrays.set_anchors_preset(Control.PRESET_FULL_RECT)
	_godrays.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/godrays.gdshader")
	_godrays.material = m
	layer.add_child(_godrays)
	var vig := ColorRect.new()
	vig.set_anchors_preset(Control.PRESET_FULL_RECT)
	vig.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var vm := ShaderMaterial.new()
	var vs := Shader.new()
	vs.code = """shader_type canvas_item;
uniform float strength = 0.55;
void fragment(){
	vec2 d = UV - 0.5; d.x *= 1.4;
	float v = smoothstep(0.35, 0.95, length(d));
	COLOR = vec4(0.02, 0.04, 0.06, v * strength);
}"""
	vm.shader = vs
	vig.material = vm
	layer.add_child(vig)
	# drifting pollen in screen space
	var p := CPUParticles2D.new()
	p.amount = 40
	p.lifetime = 9
	p.preprocess = 9
	p.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	p.emission_rect_extents = Vector2(1100, 600)
	p.position = Vector2(960, 540)
	p.gravity = Vector2(6, 4)
	p.initial_velocity_min = 4
	p.initial_velocity_max = 16
	p.spread = 180
	p.scale_amount_min = 1.5
	p.scale_amount_max = 4
	p.texture = Art.glow_texture(32, 1.5)
	p.material = Art.add_material()
	p.color = Color(1, 0.95, 0.75, 0.35)
	layer.add_child(p)


func _process(_d: float) -> void:
	var cx := cam.get_screen_center_position().x if cam else 0.0
	var r := Game.restore_at(cx)
	if _godrays:
		(_godrays.material as ShaderMaterial).set_shader_parameter("intensity", 0.1 + 0.22 * r)
	for f in _fireflies:
		f.modulate.a = Game.restore_at(f.position.x)
		f.emitting = f.modulate.a > 0.05


# ================================================================= story triggers

func _build_triggers() -> void:
	var touch := Game.is_touch
	_trigger(Rect2(2050, -400, 200, 400), func():
		Game.hint("Hold ✋ next to the crate to grab it, then push or pull." if touch
			else "Hold E next to the crate to grab it, then push or pull."))
	_trigger(Rect2(3850, -500, 120, 500), func():
		if wisp.is_active():
			Game.hint("The glyphs answer Wisp's light. Guide Wisp ahead of you.", 5.0))
	_trigger(Rect2(4960, -500, 120, 500), func():
		Game.set_flag("pit_crossed")
		Game.checkpoint = Vector2(5000, GROUND_Y)
		if not gate.opened:
			Game.hint("That crystal is far out of Wrench's reach... but not Wisp's.", 5.0))
	_trigger(Rect2(5500, -500, 120, 500), func():
		if not Game.has_flag("bridge_done"):
			hud.show_card("Mossbound Steps", "The Broken Bridge"))
	_trigger(Rect2(6700, -500, 120, 500), func():
		Game.checkpoint = Vector2(6750, GROUND_Y)
		if not Game.has_flag("garden_done"):
			hud.show_card("Mossbound Steps", "The Sleeping Garden"))
	_trigger(Rect2(9000, -500, 120, 500), func():
		Game.checkpoint = Vector2(9050, GROUND_Y)
		if not Game.has_flag("beacon_lit"):
			hud.show_card("Mossbound Steps", "The First Beacon")
			Game.hint("The lift is dead... a node on its deck waits for power.", 5.0))


func _trigger(r: Rect2, cb: Callable) -> void:
	world.add_child(Trigger.new().setup(r, cb))


# ================================================================= flow

func begin(continue_game: bool) -> void:
	if continue_game and Game.load_progress():
		_apply_saved_state()
		wrench.global_position = Game.checkpoint if Game.checkpoint != Vector2.ZERO else Vector2(300, -10)
		cam.snap()
		wrench.set_awake(true)
		hud.show_card("Chapter One", "Mossbound Steps", 2.5)
		_music_for_state()
		return
	Game.reset_progress()
	_wake_up()


func _apply_saved_state() -> void:
	if (Game.has_flag("lantern_fixed") or Game.has_gear) and is_instance_valid(gear):
		gear.queue_free()
	if Game.has_flag("lantern_fixed"):
		lantern.set_lit(true, true)
		wisp.appear(Game.checkpoint + Vector2(-60, -200))
		Game.restore_range(3000, 4200)
	if Game.has_flag("gate_open"):
		gate_node.force_power(true)
	if Game.has_flag("bridge_done"):
		lever.set_done_instant()
		bridge.deploy(true)
		bridge_node.latch = true
		Game.restore_range(4000, 8450)
	if Game.has_flag("garden_done"):
		fountain.start(true)       # first, so power/valve signals don't replay the cutscene
		valve.is_turned = true
		pump.latch = true
		pump.force_power(true)
		Game.restore_range(5100, 10300)
	if Game.has_flag("lift_up"):
		lift.set_top_instant()
	if Game.has_flag("beacon_lit"):
		beacon.ignite(true)
		beacon.key.is_turned = true
		beacon.core.force_power(true)
		Game.restore_range(-500, 12500)
	for b in get_tree().get_nodes_in_group("bloom"):
		if Game.restore_at(b.global_position.x) > 0.55:
			b.call("bloom", true)


func _music_for_state() -> void:
	if Game.has_flag("bridge_done"):
		Sfx.music("living")
	else:
		Sfx.music("dormant")
	Sfx.ambience("wind")


## Opening: title over the sleeping robot.
func show_title() -> void:
	wrench.global_position = Vector2(250, -6)
	wrench.rig.rotation = -1.35
	wrench.rig.position = Vector2(-30, -20)
	cam.snap()
	cam.focus(Vector2(520, -380), 0.95)
	Sfx.music("dormant", 4.0)
	Sfx.ambience("wind")
	hud.fade_in(3.0)
	hud.show_title(FileAccess.file_exists(Game.SAVE_PATH) and Game.load_progress())


func _wake_up() -> void:
	Game.input_locked = true
	cam.focus(Vector2(300, -200), 1.1)
	var t := create_tween()
	t.tween_interval(1.2)
	t.tween_callback(func():
		wrench.set_awake(true)
		Sfx.play("boot", -2))
	t.tween_interval(1.4)
	t.tween_property(wrench.rig, "rotation", 0.0, 0.6).set_trans(Tween.TRANS_BACK)
	t.parallel().tween_property(wrench.rig, "position", Vector2.ZERO, 0.6)
	t.tween_callback(func():
		Sfx.play("land", -4)
		cam.release_focus()
		Game.input_locked = false
		Game.set_flag("woke")
		Game.checkpoint = Vector2(300, -10)
		hud.show_card("Chapter One", "Mossbound Steps")
		Game.hint("Use ◀ ▶ to move and ▲ to jump." if Game.is_touch
			else "Move with A / D or ← →.  Jump with Space.", 6.0))


func _on_lantern_repaired() -> void:
	Game.set_flag("lantern_fixed")
	Game.checkpoint = Vector2(3500, GROUND_Y)
	Game.input_locked = true
	var head := lantern.global_position + Vector2(0, -Lantern.HEIGHT * 0.875)
	cam.focus(head + Vector2(-100, 120), 1.25)
	Sfx.music("wisp_theme", 2.5)
	var t := create_tween()
	t.tween_interval(1.6)
	t.tween_callback(func():
		var burst := Art.sparks(Art.WISP_CYAN, 60, 180, 420)
		burst.gravity = Vector2.ZERO
		burst.global_position = head
		fx.add_child(burst)
		burst.emitting = true
		wisp.appear(head)
		wisp.state = Wisp.State.HOVER
		wisp.target = head + Vector2(0, -30)
		Game.restore_wave(lantern.global_position.x, 650, 500))
	t.tween_interval(1.4)
	t.tween_callback(func():
		wisp.target = wrench.global_position + Vector2(40, -150))
	t.tween_interval(1.4)
	t.tween_callback(func():
		wisp.state = Wisp.State.FOLLOW
		hud.show_card("Mossbound Steps", "Meeting Wisp"))
	t.tween_interval(1.5)
	t.tween_callback(func():
		cam.release_focus()
		Game.input_locked = false
		Game.hint("Tap anywhere to guide Wisp. Tap Wrench to call it back." if Game.is_touch
			else "Click anywhere to guide Wisp.  Right-click or Q calls it back.", 7.0))


func _on_lever_pulled() -> void:
	Game.input_locked = true
	bridge_node.latch = true
	cam.focus(Vector2(6250, -200), 0.85)
	bridge.deploy()
	bridge.deployed.connect(func():
		Game.set_flag("bridge_done")
		Game.checkpoint = Vector2(5800, GROUND_Y)
		Game.restore_wave(6250, 2200, 700)
		Sfx.play("restore", 0)
		Sfx.music("living", 4.0)
		cam.shake(4, 0.8)
		var t := create_tween()
		t.tween_interval(2.5)
		t.tween_callback(func():
			cam.release_focus()
			Game.input_locked = false), CONNECT_ONE_SHOT)


func _on_fountain() -> void:
	Game.set_flag("garden_done")
	Game.checkpoint = Vector2(7600, -110)
	Game.input_locked = true
	cam.focus(fountain.global_position + Vector2(0, -160), 1.05)
	var t := create_tween()
	t.tween_interval(1.6)
	t.tween_callback(func():
		Game.restore_wave(fountain.global_position.x, 2700, 650)
		Sfx.play("restore", 0))
	t.tween_interval(3.5)
	t.tween_callback(func():
		cam.release_focus()
		Game.input_locked = false
		Game.hint("The garden breathes again.", 3.0))


func _on_beacon() -> void:
	Game.set_flag("beacon_lit")
	Game.input_locked = true
	Sfx.play("beacon", 0)
	Sfx.music("finale", 2.0, -2.0)
	cam.focus(beacon.global_position + Vector2(-300, -600), 0.7)
	cam.shake(6, 2.0)
	var t := create_tween()
	t.tween_interval(1.5)
	t.tween_callback(func():
		Game.restore_wave(beacon.global_position.x, 12000, 1400)
		Sfx.play("restore", 0))
	t.tween_interval(4.5)
	t.tween_callback(func(): cam.focus(Vector2(8400, -900), 0.45))
	t.tween_interval(5.0)
	t.tween_callback(func(): hud.show_card("End of Chapter One", "Cloudbridge Foundry awaits", 6.0))
	t.tween_interval(9.0)
	t.tween_callback(func():
		cam.release_focus()
		Game.input_locked = false
		Game.hint("Thank you for playing the Wisp & Wrench demo.", 8.0))
