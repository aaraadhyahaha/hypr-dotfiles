/* Has a resized window been drawn again? dockfx-stage.c asks, pour-test.c checks it. */
#pragma once
#include <glib.h>
#include <string.h>

#define REDRAW_EDGE 32 /* px left out at each edge: corners are rounded where the window ends now */

/* Until an app has drawn its new size, the compositor shows its old picture from the top left corner, cut
 * off or with its last pixels drawn out. So: is what `now` shares with `old` still the same? 4 bytes a px. */
static gboolean same_picture(const guint8 *old, int ow, int oh, const guint8 *now, int nw, int nh) {
  int w = MIN(ow, nw) - 2 * REDRAW_EDGE, h = MIN(oh, nh) - REDRAW_EDGE;
  if (w <= 0 || h <= REDRAW_EDGE) return FALSE;
  for (int y = REDRAW_EDGE; y < h; y++)
    if (memcmp(old + ((gsize)y * ow + REDRAW_EDGE) * 4, now + ((gsize)y * nw + REDRAW_EDGE) * 4, (gsize)w * 4) != 0) return FALSE;
  return TRUE;
}
