#pragma once
#include <gio/gio.h>

G_BEGIN_DECLS

#define DOCK_FX_TYPE_STAGE (dock_fx_stage_get_type())
G_DECLARE_FINAL_TYPE(DockFxStage, dock_fx_stage, DOCK_FX, STAGE, GObject)

DockFxStage *dock_fx_stage_new(double x1, double y1, double x2, double y2);
void dock_fx_stage_capture(DockFxStage *self, guint serial, const char *toplevel);
void dock_fx_stage_recapture(DockFxStage *self, guint serial, const char *toplevel, int width, int height);
void dock_fx_stage_save_async(DockFxStage *self, const char *path, int max, GCancellable *cancellable,
                              GAsyncReadyCallback callback, gpointer user_data);
gboolean dock_fx_stage_save_finish(DockFxStage *self, GAsyncResult *result, GError **error);
void dock_fx_stage_rehearse(DockFxStage *self, const char *output, int width, int height);
void dock_fx_stage_open(DockFxStage *self, const char *output, int width, int height);
void dock_fx_stage_close(DockFxStage *self);
void dock_fx_stage_set_window(DockFxStage *self, double x, double y, double w, double h, double radius,
                              double alpha, gboolean scale, int side);
void dock_fx_stage_set_target(DockFxStage *self, double x, double y, double w, double h, double radius);
void dock_fx_stage_set_tile(DockFxStage *self, GBytes *rgba, int width, int height, double x, double y,
                            double w, double h);
void dock_fx_stage_show(DockFxStage *self, guint serial, double t);
void dock_fx_stage_pour(DockFxStage *self, guint serial, double from, double to, double ms);
void dock_fx_stage_hold(DockFxStage *self, double t);
char *dock_fx_stage_dup_stats(DockFxStage *self);

G_END_DECLS
