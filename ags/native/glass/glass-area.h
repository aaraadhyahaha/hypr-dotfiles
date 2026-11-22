#pragma once

#include <gtk/gtk.h>

G_BEGIN_DECLS

#define GLASS_TYPE_AREA (glass_area_get_type())
G_DECLARE_FINAL_TYPE(GlassArea, glass_area, GLASS, AREA, GtkWidget)

/**
 * glass_area_new:
 *
 * Returns: (transfer floating): a new #GlassArea
 */
GtkWidget *glass_area_new(void);

const GError *glass_area_get_error(GlassArea *self);

G_END_DECLS
