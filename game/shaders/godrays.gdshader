// Soft animated light shafts. Apply to a ColorRect / Sprite with additive blending.
shader_type canvas_item;
render_mode blend_add;

uniform vec4 ray_color : source_color = vec4(1.0, 0.86, 0.55, 1.0);
uniform float intensity = 0.22;
uniform float angle = 0.35;
uniform float speed = 0.04;

float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) {
	float i = floor(x); float f = fract(x);
	return mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, f));
}

void fragment() {
	vec2 uv = UV;
	float x = uv.x + uv.y * angle;
	float t = TIME * speed;
	float rays = noise(x * 9.0 + t * 3.0) * 0.6 + noise(x * 23.0 - t * 5.0) * 0.4;
	rays = pow(rays, 2.4);
	float fade = smoothstep(1.0, 0.0, uv.y) * smoothstep(0.0, 0.25, uv.x) * smoothstep(1.0, 0.75, uv.x);
	COLOR = vec4(ray_color.rgb * rays * fade * intensity, 1.0);
}
