/* SPDX-License-Identifier: LGPL-2.1-or-later */
/*
 * chroma_cells.frag - Colour of each 2x2 cell of a packed raw Bayer image
 *
 * Renders one texel per Bayer cell: the red, mean green and blue pixels after
 * black level, lens shading and white balance correction, square root
 * encoded so that 8 bits keep the precision of dark colours. The debayering
 * shader samples it with bilinear filtering to smooth the chroma noise.
 */

#ifdef GL_ES
precision highp float;
#endif

#if defined(RAW10P)
#define BPP		1.25
#elif defined(RAW12P)
#define BPP		1.5
#else
#error Invalid raw format
#endif

/*
 * The least significant bits of a group of GROUP pixels follow its most
 * significant bytes in one extra byte, LSB_BITS per pixel, first pixel in
 * the lowest bits.
 */
#if defined(RAW10P)
#define GROUP		4.0
#define LSB_BITS	2.0
#elif defined(RAW12P)
#define GROUP		2.0
#define LSB_BITS	4.0
#endif

varying vec2 textureOut;

uniform vec2 tex_size;
uniform vec2 tex_step;
uniform vec2 tex_bayer_first_red;
uniform sampler2D tex_y;
uniform vec3 awb;
uniform vec3 blacklevel;

#if defined(APPLY_LSC)
uniform sampler2D lsc_tex;
#endif

/*
 * Value of the packed pixel at (x, y) with all its bits. Most significant
 * byte / 255 plus the low bits on the same scale keeps the 8 bit black level
 * exact (RAW10 code 64 = 16 / 255) and white within 0.3% of 1.0, where the
 * colour pipeline clips anyway. Reading only the most significant byte
 * truncated every pixel and darkened shadows by 1.5 RAW10 codes on average.
 */
float packed_value(float x, float y)
{
	float msb = texture2D(tex_y, vec2(floor(BPP * x + 0.02), y) * tex_step).r;
	float group = floor(x / GROUP);
	float lsb_x = floor(group * GROUP * BPP + 0.02) + GROUP;
	float lsb = floor(texture2D(tex_y, vec2(lsb_x, y) * tex_step).r * 255.0 + 0.5);
	float scale = exp2(LSB_BITS);
	float bits = mod(floor(lsb / exp2(LSB_BITS * (x - group * GROUP))), scale);
	return msb + bits / (255.0 * scale);
}

float fetch(vec2 p)
{
	return packed_value(p.x, p.y);
}

#if defined(PDAF_TILE)
/*
 * Replacement for the autofocus pixel at p: the mean of its four neighbours
 * of the same colour, two pixels away, or of those inside the image twice.
 */
float pdaf_mean(vec2 p)
{
	vec2 last = tex_size - vec2(1.0);
	vec2 before = p + vec2(p.x < 2.0 ? 2.0 : -2.0, p.y < 2.0 ? 2.0 : -2.0);
	vec2 after = p + vec2(p.x + 2.0 > last.x ? -2.0 : 2.0,
			      p.y + 2.0 > last.y ? -2.0 : 2.0);
	return 0.25 * (fetch(vec2(before.x, p.y)) + fetch(vec2(after.x, p.y)) +
		       fetch(vec2(p.x, before.y)) + fetch(vec2(p.x, after.y)));
}
#endif

void main(void)
{
	/* The red pixel of the cell, at even distance from the first red */
	vec2 o = 2.0 * floor(textureOut * tex_size / 2.0) +
		 mod(tex_bayer_first_red, 2.0);
	o = min(o, tex_size - vec2(2.0));

#if defined(PDAF_TILE)
	/*
	 * An autofocus pixel would tint its cell, and the cells smoothed with
	 * it: take the mean of its neighbours instead, as the debayering does.
	 */
	vec2 pdaf_tap = vec2(99.0);
	vec2 pdaf_tap2 = vec2(99.0);
	PDAF_FIND(mod(o, PDAF_TILE), pdaf_tap, pdaf_tap2)
	/* On one line: GLSL ES 1.00 has no line continuation. */
	#define cell(x, y) ((vec2(x, y) == pdaf_tap || vec2(x, y) == pdaf_tap2) ? pdaf_mean(o + vec2(x, y)) : fetch(o + vec2(x, y)))
#else
	#define cell(x, y) fetch(o + vec2(x, y))
#endif
	vec3 rgb = vec3(cell(0.0, 0.0),
			0.5 * (cell(1.0, 0.0) + cell(0.0, 1.0)),
			cell(1.0, 1.0));

	rgb = (rgb - blacklevel) / (1.0 - blacklevel);
#if defined(APPLY_LSC)
	rgb = rgb * (texture2D(lsc_tex, textureOut).rgb * 4.0);
#endif
	rgb = clamp(rgb * awb, vec3(0.0), vec3(1.0));

	gl_FragColor = vec4(sqrt(rgb), 1.0);
}
