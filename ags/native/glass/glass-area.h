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

gboolean glass_area_load_backdrop(GlassArea *self, const char *path, GError **error);
void glass_area_clear_backdrop(GlassArea *self);
double glass_area_measure_luminance(GlassArea *self, double x, double y, double width, double height);
double glass_area_measure_quantile(GlassArea *self, double x, double y, double width, double height, double q);
double glass_area_measure_detail(GlassArea *self, double x, double y, double width, double height);
void glass_area_set_origin(GlassArea *self, double x, double y);
void glass_area_set_shape_count(GlassArea *self, int n);
void glass_area_set_shape(GlassArea *self, int index, double x, double y, double width, double height,
                          double radius, double press, double lens, double tint, double dim);
void glass_area_set_glow(GlassArea *self, int index, double glow, double x, double y);
void glass_area_set_shape_extra(GlassArea *self, int index, double frost, double energy);
void glass_area_set_highlight_count(GlassArea *self, int n);
void glass_area_set_highlight_platter(GlassArea *self, int index, gboolean platter);
void glass_area_set_highlight(GlassArea *self, int index, double x, double y, double width, double height,
                              double radius, double alpha, double lens, double energy, double r, double g,
                              double b);
void glass_area_set_accent_color(GlassArea *self, double r, double g, double b);
gboolean glass_area_set_param(GlassArea *self, const char *name, double value);
void glass_area_set_tint_color(GlassArea *self, double r, double g, double b);

G_END_DECLS
