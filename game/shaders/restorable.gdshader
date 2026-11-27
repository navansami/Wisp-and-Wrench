// Shifts art between "dormant" (desaturated, cool, dim) and "living" (full color)
// based on the global restoration map sampled at the fragment's world x.
shader_type canvas_item;

global uniform sampler2D restore_map : filter_linear, repeat_disable;
global uniform float level_width;
global uniform float cam_left;
global uniform float view_width;

uniform float dormant_strength : hint_range(0.0, 1.0) = 1.0;
uniform bool screen_space = false;   // for parallax layers: use what's under them on screen
uniform vec4 dormant_tint : source_color = vec4(0.86, 0.88, 0.94, 1.0);
uniform float living_boost : hint_range(0.0, 0.5) = 0.08;

varying float world_x;

void vertex() {
	world_x = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).x;
}

void fragment() {
	vec4 c = texture(TEXTURE, UV) * COLOR;
	float wx = screen_space ? cam_left + SCREEN_UV.x * view_width : world_x;
	float r = texture(restore_map, vec2(clamp(wx / level_width, 0.0, 1.0), 0.5)).r;
	float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
	vec3 dormant = mix(vec3(l), c.rgb, 0.42) * dormant_tint.rgb * 0.9;
	vec3 living = mix(vec3(l), c.rgb, 1.0 + living_boost) * (1.0 + living_boost * 0.5);
	c.rgb = mix(living, dormant, (1.0 - r) * dormant_strength);
	COLOR = c;
}
