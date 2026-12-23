/* The pour's arithmetic, without GL: dockfx-stage.c draws it, pour-test.c checks it. */
#pragma once
#include <glib.h>
#include <math.h>

#define SPREAD 0.6f   /* how much of the movement the far end trails the dock end by */
#define KNEE 0.15f    /* a row eases into its squeeze over this: a hard start would put a corner in the side */
#define HANDOVER 0.8f /* from here the picture gives way to what the dock draws there */

typedef struct {
  float x, y, w, h;
} Box;

static float bezier(const float c[4], float p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  float cx = 3 * c[0], bx = 3 * (c[2] - c[0]) - cx, ax = 1 - cx - bx;
  float cy = 3 * c[1], by = 3 * (c[3] - c[1]) - cy, ay = 1 - cy - by;
  float lo = 0, hi = 1, t = p;
  for (int i = 0; i < 22; i++) { /* always lands, and a frame needs a few hundred of these at most */
    float x = ((ax * t + bx) * t + cx) * t;
    if (x < p) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return ((ay * t + by) * t + cy) * t;
}

static float mix(float a, float b, float t) { return a + (b - a) * t; }

/* 0 until the row's turn, then up to 1, with no jump in speed where it starts */
static float turn(float u) { return u <= 0 ? 0 : u < 2 * KNEE ? u * u / (4 * KNEE) : MIN(1, u - KNEE); }

static float handover(float t) {
  float u = CLAMP((t - HANDOVER) / (1 - HANDOVER), 0, 1);
  return u * u * (3 - 2 * u);
}

/* The funnel at t: `rows` + 1 lines across it, each as two vertices of along, cross, left, width (cross is
 * left to the caller). Along is y for a bottom dock and x for a side dock. Returns `rows`. */
static int pour_rows(float *mesh, int max, const float curve[4], float t, Box win, Box icon, int side, gboolean scale,
                     float *start, float *size) {
  float a0 = side ? win.x : win.y, aw = side ? win.w : win.h;
  float c0 = side ? win.y : win.x, cw = side ? win.h : win.w;
  float ia = side ? icon.x : icon.y, iaw = side ? icon.w : icon.h;
  float ic = side ? icon.y : icon.x, icw = side ? icon.h : icon.w;
  float e = bezier(curve, t);
  *start = mix(a0, ia, e);
  *size = mix(aw, iaw, e);
  int rows = scale || t <= 0 ? 1 : CLAMP((int)ceilf(*size / 2), 16, max);
  for (int i = 0; i <= rows; i++) {
    float v = (float)i / rows;
    float lead = side == 1 ? 1 - v : v; /* the end nearest the dock goes first */
    float q = scale ? e : bezier(curve, turn(t * (1 + SPREAD + KNEE) - (1 - lead) * SPREAD));
    float *row = mesh + i * 8;
    row[0] = row[4] = *start + v * *size;
    row[1] = row[5] = 0;
    row[2] = row[6] = mix(c0, ic, q);
    row[3] = row[7] = mix(cw, icw, q);
  }
  return rows;
}
