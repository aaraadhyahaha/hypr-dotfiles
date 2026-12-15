#!/usr/bin/env python3
"""A stand-in MPRIS player for UI shots, on whatever session bus it is started under (the lab's).

usage: fake-mpris.py TITLE ARTIST [COVER_PATH]    runs until killed
"""
import sys

from gi.repository import Gio, GLib

ROOT = "org.mpris.MediaPlayer2"
XML = """
<node>
  <interface name="org.mpris.MediaPlayer2">
    <property name="Identity" type="s" access="read"/>
    <property name="DesktopEntry" type="s" access="read"/>
    <property name="CanQuit" type="b" access="read"/>
    <property name="CanRaise" type="b" access="read"/>
    <property name="HasTrackList" type="b" access="read"/>
  </interface>
  <interface name="org.mpris.MediaPlayer2.Player">
    <method name="Next"/><method name="Previous"/><method name="PlayPause"/>
    <property name="PlaybackStatus" type="s" access="read"/>
    <property name="Metadata" type="a{sv}" access="read"/>
    <property name="Position" type="x" access="read"/>
    <property name="Volume" type="d" access="read"/>
    <property name="Rate" type="d" access="read"/>
    <property name="CanGoNext" type="b" access="read"/>
    <property name="CanGoPrevious" type="b" access="read"/>
    <property name="CanPlay" type="b" access="read"/>
    <property name="CanPause" type="b" access="read"/>
    <property name="CanSeek" type="b" access="read"/>
    <property name="CanControl" type="b" access="read"/>
  </interface>
</node>
"""

title, artist = sys.argv[1], sys.argv[2]
meta = {
    "mpris:trackid": GLib.Variant("o", "/uishot/1"),
    "mpris:length": GLib.Variant("x", 215_000_000),
    "xesam:title": GLib.Variant("s", title),
    "xesam:artist": GLib.Variant("as", [artist]),
}
if len(sys.argv) > 3:
    meta["mpris:artUrl"] = GLib.Variant("s", GLib.filename_to_uri(sys.argv[3], None))

props = {
    "Identity": GLib.Variant("s", "Music"),
    "DesktopEntry": GLib.Variant("s", ""),
    "PlaybackStatus": GLib.Variant("s", "Playing"),
    "Metadata": GLib.Variant("a{sv}", meta),
    "Position": GLib.Variant("x", 42_000_000),
    "Volume": GLib.Variant("d", 1.0),
    "Rate": GLib.Variant("d", 1.0),
    **{k: GLib.Variant("b", False) for k in ("CanQuit", "CanRaise", "HasTrackList", "CanSeek")},
    **{k: GLib.Variant("b", True) for k in ("CanGoNext", "CanGoPrevious", "CanPlay", "CanPause", "CanControl")},
}


def get(_conn, _sender, _path, _iface, name):
    return props[name]


def call(_conn, _sender, _path, _iface, _method, _args, invocation):
    invocation.return_value(None)


def acquired(conn, _name):
    for iface in Gio.DBusNodeInfo.new_for_xml(XML).interfaces:
        conn.register_object("/org/mpris/MediaPlayer2", iface, call, get, None)


Gio.bus_own_name(Gio.BusType.SESSION, f"{ROOT}.uishot", Gio.BusNameOwnerFlags.NONE, acquired, None, None)
GLib.MainLoop().run()
