// Ancient glyph slab: ghostly when dormant, solid and glowing when Wisp is near.
shader_type canvas_item;

uniform float reveal : hint_range(0.0, 1.0) = 0.0;
uniform vec4 glow_color : source_color = vec4(0.4, 0.95, 1.0, 1.0);

void fragment() {
	vec4 c = texture(TEXTURE, UV);
	float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
	// cyan-ish glyph pixels glow
	float glyph = smoothstep(0.1, 0.35, c.b - c.r);
	float shimmer = 0.5 + 0.5 * sin(TIME * 3.0 + UV.x * 20.0);
	vec3 ghost = vec3(0.5, 0.85, 1.0) * (0.35 + l * 0.6);
	vec3 col = mix(ghost, c.rgb, reveal);
	col += glow_color.rgb * glyph * (0.4 + 0.6 * reveal) * (0.7 + 0.3 * shimmer);
	float a = c.a * mix(0.22 + 0.08 * shimmer, 1.0, reveal);
	COLOR = vec4(col, a);
}
