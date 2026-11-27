// Stylized falling / pooled water ribbon. Use on a ColorRect sized to the stream.
shader_type canvas_item;

uniform vec4 deep : source_color = vec4(0.35, 0.8, 0.95, 0.42);
uniform vec4 foam : source_color = vec4(0.85, 1.0, 1.0, 0.95);
uniform float flow = 1.0;       // 1 = falling stream, 0 = still pool
uniform float amount : hint_range(0.0, 1.0) = 1.0;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void fragment() {
	vec2 uv = UV;
	float t = TIME;
	float n = noise(vec2(uv.x * 8.0, uv.y * 3.0 - t * 2.5 * flow) ) * 0.6
			+ noise(vec2(uv.x * 20.0 + t * 0.3, uv.y * 8.0 - t * 4.0 * flow)) * 0.4;
	float streak = smoothstep(0.55, 0.85, n);
	float edge = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
	float reveal = step(uv.y, amount);
	vec4 c = mix(deep, foam, streak);
	float vfade = smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.85, uv.y);
	c.a *= edge * vfade * reveal * mix(0.8, 1.0, streak);
	COLOR = c;
}
