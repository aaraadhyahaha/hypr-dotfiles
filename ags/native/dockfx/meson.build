project('dockfx', 'c',
  version: '0.1.0',
  default_options: ['c_std=gnu11', 'warning_level=2', 'buildtype=release'])
add_project_arguments('-Wno-unused-parameter', language: 'c')

wl = dependency('wayland-client')
deps = [dependency('gio-2.0'), dependency('gdk-pixbuf-2.0'), wl, dependency('wayland-egl'),
  dependency('egl'), dependency('glesv2'), meson.get_compiler('c').find_library('m')]

scanner = find_program('wayland-scanner')
wp = dependency('wayland-protocols').get_variable('pkgdatadir')
xmls = [
  'wlr-layer-shell-unstable-v1.xml', # not packaged on Arch: from wlroots/wlr-protocols
  wp / 'stable/xdg-shell/xdg-shell.xml', # layer-shell's popups refer to it
  wp / 'stable/viewporter/viewporter.xml',
  wp / 'stable/presentation-time/presentation-time.xml',
  wp / 'staging/ext-foreign-toplevel-list/ext-foreign-toplevel-list-v1.xml',
  wp / 'staging/ext-image-capture-source/ext-image-capture-source-v1.xml',
  wp / 'staging/ext-image-copy-capture/ext-image-copy-capture-v1.xml',
]
glue = []
foreach xml : xmls
  glue += custom_target(input: xml, output: '@BASENAME@.h', command: [scanner, 'client-header', '@INPUT@', '@OUTPUT@'])
  glue += custom_target(input: xml, output: '@BASENAME@.c', command: [scanner, 'private-code', '@INPUT@', '@OUTPUT@'])
endforeach

lib = shared_library('dockfx-1', ['dockfx-stage.c', glue], dependencies: deps, version: '0.1.0', install: true)

import('gnome').generate_gir(lib,
  sources: files('dockfx-stage.h', 'dockfx-stage.c'),
  namespace: 'DockFx',
  nsversion: '1',
  identifier_prefix: 'DockFx',
  symbol_prefix: 'dock_fx',
  includes: ['GObject-2.0', 'Gio-2.0'],
  install: true)

test('pour', executable('pour-test', 'pour-test.c', dependencies: [dependency('glib-2.0'), deps[-1]]))
