#include "pour.h"
#include "redraw.h"

#define LINES 1024
static const float LINEAR[4] = {0, 0, 1, 1}, STANDARD[4] = {0.25, 0.1, 0.25, 1};
static const Box WIN = {100, 100, 800, 600}, ICON = {900, 1000, 48, 48};
static float mesh[(LINES + 1) * 8];

static void near(float a, float b) { g_assert_cmpfloat_with_epsilon(a, b, 0.01); }

static void ends(void) {
  for (int side = 0; side < 3; side++)
    for (int scale = 0; scale < 2; scale++)
      for (int t = 0; t < 2; t++) {
        float start, size;
        int n = pour_rows(mesh, LINES, STANDARD, t, WIN, ICON, side, scale, &start, &size);
        Box b = t ? ICON : WIN;
        for (int i = 0; i <= n; i++) {
          near(mesh[i * 8 + 2], side ? b.y : b.x);
          near(mesh[i * 8 + 3], side ? b.h : b.w);
        }
        near(start, side ? b.x : b.y);
        near(size, side ? b.w : b.h);
        near(mesh[0], start);
        near(mesh[n * 8], start + size);
      }
}

static void dock_end_leads(void) {
  float start, size;
  int n = pour_rows(mesh, LINES, LINEAR, 0.5, WIN, ICON, 0, FALSE, &start, &size);
  g_assert_cmpfloat(mesh[n * 8 + 3], <, mesh[3]);
  n = pour_rows(mesh, LINES, LINEAR, 0.5, WIN, ICON, 1, FALSE, &start, &size); /* a left dock */
  g_assert_cmpfloat(mesh[3], <, mesh[n * 8 + 3]);
  n = pour_rows(mesh, LINES, LINEAR, 0.5, WIN, ICON, 2, FALSE, &start, &size);
  g_assert_cmpfloat(mesh[n * 8 + 3], <, mesh[3]);
}

/* where the squeeze starts, the slope grows from nothing instead of jumping */
static void no_corner(void) {
  for (float t = 0.1; t < 0.35; t += 0.1) {
    float start, size, steepest = 0;
    int n = pour_rows(mesh, LINES, LINEAR, t, WIN, ICON, 0, FALSE, &start, &size), first = 0;
    for (int i = 1; i <= n; i++) {
      steepest = MAX(steepest, mesh[i * 8 + 2] - mesh[(i - 1) * 8 + 2]);
      if (!first && mesh[i * 8 + 2] > WIN.x + 1e-3) first = i;
    }
    g_assert_cmpint(first, >, 1); /* the turn begins inside the window */
    g_assert_cmpfloat(mesh[first * 8 + 2] - WIN.x, <, steepest / 10);
  }
}

static void hands_over_at_the_end(void) {
  near(handover(0), 0);
  near(handover(0.8), 0);
  near(handover(0.9), 0.5);
  near(handover(1), 1);
}

static void curve(void) {
  near(bezier(LINEAR, 0.3), 0.3);
  near(bezier(STANDARD, 0.5), 0.8024);
  for (float p = 0; p < 1; p += 0.01) g_assert_cmpfloat(bezier(STANDARD, p + 0.01), >=, bezier(STANDARD, p) - 1e-5f);
}

/* a window whose px are `seed` + their place, or the old picture `from` as the compositor shows it */
static guint32 *picture(int w, int h, guint32 seed, const guint32 *from, int fw, int fh) {
  guint32 *p = g_new(guint32, w * h);
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) p[y * w + x] = from ? from[MIN(y, fh - 1) * fw + MIN(x, fw - 1)] : seed + y * 1000 + x;
  return p;
}

static void waits_for_a_redraw(void) {
  g_autofree guint32 *old = picture(200, 150, 0, NULL, 0, 0);
  const int sizes[][2] = {{400, 150}, {120, 150}, {200, 300}, {120, 100}};
  for (guint i = 0; i < G_N_ELEMENTS(sizes); i++) {
    int w = sizes[i][0], h = sizes[i][1];
    g_autofree guint32 *stale = picture(w, h, 0, old, 200, 150), *drawn = picture(w, h, 7, NULL, 0, 0);
    stale[0] = 1; /* a rounded corner */
    g_assert_true(same_picture((guint8 *)old, 200, 150, (guint8 *)stale, w, h));
    g_assert_false(same_picture((guint8 *)old, 200, 150, (guint8 *)drawn, w, h));
  }
  g_assert_false(same_picture((guint8 *)old, 200, 150, (guint8 *)old, 40, 40)); /* too small to tell */
}

int main(int argc, char **argv) {
  g_test_init(&argc, &argv, NULL);
  g_test_add_func("/pour/ends", ends);
  g_test_add_func("/pour/dock-end-leads", dock_end_leads);
  g_test_add_func("/pour/no-corner", no_corner);
  g_test_add_func("/pour/handover", hands_over_at_the_end);
  g_test_add_func("/pour/curve", curve);
  g_test_add_func("/redraw/waits", waits_for_a_redraw);
  return g_test_run();
}
