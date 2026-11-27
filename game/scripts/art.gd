class_name Art
## Shared helpers for building visuals in code.

const ART := "res://assets/art/"
const WISP_CYAN := Color(0.45, 0.95, 1.0)
const SUN_GOLD := Color(1.0, 0.82, 0.48)

static var _restorable: Shader
static var _glow_cache := {}
static var _mat_cache := {}


static func tex(id: String) -> Texture2D:
	var path := ART + id + ".png"
	if ResourceLoader.exists(path):
		return load(path)
	push_warning("missing art: " + id)
	return PlaceholderTexture2D.new()


## Material that fades art between dormant and living states.
static func restorable(strength := 1.0, screen_space := false) -> ShaderMaterial:
	var key := "%s_%s" % [strength, screen_space]
	if _mat_cache.has(key):
		return _mat_cache[key]
	if _restorable == null:
		_restorable = load("res://shaders/restorable.gdshader")
	var m := ShaderMaterial.new()
	m.shader = _restorable
	m.set_shader_parameter("dormant_strength", strength)
	m.set_shader_parameter("screen_space", screen_space)
	_mat_cache[key] = m
	return m


## Sprite whose bottom-center sits at its position (props stand on the ground).
static func prop(id: String, height: float, restore := true) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = tex(id)
	var h := float(s.texture.get_height())
	s.scale = Vector2.ONE * (height / h)
	s.centered = true
	s.offset = Vector2(0, -h * 0.5)
	if restore:
		s.material = restorable()
	return s


## Soft radial glow texture (additive friendly).
static func glow_texture(size := 256, falloff := 2.0) -> GradientTexture2D:
	var key := "%d_%s" % [size, falloff]
	if _glow_cache.has(key):
		return _glow_cache[key]
	var g := Gradient.new()
	g.set_color(0, Color(1, 1, 1, 1))
	g.set_color(1, Color(1, 1, 1, 0))
	g.add_point(0.25, Color(1, 1, 1, pow(0.75, falloff)))
	g.add_point(0.55, Color(1, 1, 1, pow(0.45, falloff) * 0.6))
	var t := GradientTexture2D.new()
	t.gradient = g
	t.width = size
	t.height = size
	t.fill = GradientTexture2D.FILL_RADIAL
	t.fill_from = Vector2(0.5, 0.5)
	t.fill_to = Vector2(1.0, 0.5)
	_glow_cache[key] = t
	return t


static func add_material() -> CanvasItemMaterial:
	var m := CanvasItemMaterial.new()
	m.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	return m


## Additive glow sprite.
static func glow(color: Color, radius: float, energy := 1.0) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = glow_texture()
	s.material = add_material()
	s.modulate = Color(color.r * energy, color.g * energy, color.b * energy, 1.0)
	s.scale = Vector2.ONE * (radius * 2.0 / 256.0)
	return s


## Real 2D light (affects lit sprites).
static func light(color: Color, radius: float, energy := 1.0) -> PointLight2D:
	var l := PointLight2D.new()
	l.texture = glow_texture(256, 1.2)
	l.texture_scale = radius * 2.0 / 256.0
	l.color = color
	l.energy = energy
	l.blend_mode = Light2D.BLEND_MODE_ADD
	return l


## Small sparkle particle burst.
static func sparks(color: Color, amount := 24, spread := 180.0, speed := 220.0) -> CPUParticles2D:
	var p := CPUParticles2D.new()
	p.emitting = false
	p.one_shot = true
	p.amount = amount
	p.lifetime = 0.9
	p.explosiveness = 0.9
	p.spread = spread
	p.direction = Vector2.UP
	p.initial_velocity_min = speed * 0.4
	p.initial_velocity_max = speed
	p.gravity = Vector2(0, 380)
	p.scale_amount_min = 3.0
	p.scale_amount_max = 6.0
	p.texture = glow_texture(32, 1.5)
	p.material = add_material()
	var ramp := Gradient.new()
	ramp.set_color(0, Color(color.r * 2.0, color.g * 2.0, color.b * 2.0, 1.0))
	ramp.set_color(1, Color(color.r, color.g, color.b, 0.0))
	p.color_ramp = ramp
	return p


static func tween_alpha(node: CanvasItem, to: float, time: float) -> Tween:
	var t := node.create_tween()
	t.tween_property(node, "modulate:a", to, time)
	return t
