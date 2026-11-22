project('glass', 'c',
  version: '0.1.0',
  default_options: ['c_std=c11', 'warning_level=2', 'buildtype=release'])

gtk = dependency('gtk4', version: '>= 4.24')
epoxy = dependency('epoxy')
m = meson.get_compiler('c').find_library('m')

headers = files('glass-area.h')
sources = files('glass-area.c')

lib = shared_library('glass-1', sources,
  dependencies: [gtk, epoxy, m],
  version: '0.1.0',
  install: true)

gnome = import('gnome')
gnome.generate_gir(lib,
  sources: [headers, sources],
  namespace: 'Glass',
  nsversion: '1',
  identifier_prefix: 'Glass',
  symbol_prefix: 'glass',
  includes: ['Gtk-4.0'],
  install: true)
