#!/usr/bin/env python3
"""Virtual pointer for the dock lab (wlr-virtual-pointer, raw Wayland wire protocol, no dependencies).

Usage: vpointer.py WIDTH HEIGHT 'CMD; CMD; …'      (WIDTH HEIGHT = size of the output, logical px)
  move X Y [STEPS]   absolute move, in STEPS interpolated steps (16ms apart)
  down [btn] | up [btn]    btn = left (default) | right | middle
  click [btn]
  scroll DY          vertical scroll, positive = down
  sleep MS
All commands run on ONE device, so press-drag-release works.
Drives whatever compositor WAYLAND_DISPLAY names: run it only inside the lab (see env.sh).
"""
import os, socket, struct, subprocess, sys, time

BTN = {"left": 0x110, "right": 0x111, "middle": 0x112}


class Wl:
    def __init__(self):
        name = os.environ["WAYLAND_DISPLAY"]
        path = name if name.startswith("/") else os.path.join(os.environ["XDG_RUNTIME_DIR"], name)
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(path)
        self.buf = b""
        self.next = 2
        self.globals = {}

    def new_id(self):
        self.next += 1
        return self.next - 1

    def send(self, obj, op, payload=b""):
        self.s.sendall(struct.pack("<II", obj, ((8 + len(payload)) << 16) | op) + payload)

    def recv(self):
        while True:
            if len(self.buf) >= 8:
                obj, so = struct.unpack_from("<II", self.buf)
                size = so >> 16
                if len(self.buf) >= size:
                    body, self.buf = self.buf[8:size], self.buf[size:]
                    return obj, so & 0xFFFF, body
            data = self.s.recv(4096)
            if not data:
                raise SystemExit("vpointer: compositor closed the connection")
            self.buf += data

    def roundtrip(self, registry=None):
        cb = self.new_id()
        self.send(1, 0, struct.pack("<I", cb))  # wl_display.sync
        while True:
            obj, op, body = self.recv()
            if obj == cb:
                return
            if obj == 1 and op == 0:
                raise SystemExit(f"vpointer: protocol error {body!r}")
            if obj == registry and op == 0:  # wl_registry.global
                name, n = struct.unpack_from("<II", body)
                iface = body[8 : 8 + n - 1].decode()
                self.globals[iface] = name

    def bind(self, registry, iface, version):
        oid = self.new_id()
        raw = iface.encode() + b"\0"
        pad = raw + b"\0" * (-len(raw) % 4)
        self.send(registry, 0, struct.pack("<II", self.globals[iface], len(raw)) + pad + struct.pack("<II", version, oid))
        return oid


def main():
    width, height, script = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    wl = Wl()
    registry = wl.new_id()
    wl.send(1, 1, struct.pack("<I", registry))  # wl_display.get_registry
    wl.roundtrip(registry)
    manager = wl.bind(registry, "zwlr_virtual_pointer_manager_v1", 1)
    ptr = wl.new_id()
    wl.send(manager, 0, struct.pack("<II", 0, ptr))  # create_virtual_pointer(seat=null)
    wl.roundtrip()
    # interpolated moves start where the cursor really is, not at the screen centre
    at = subprocess.run(["hyprctl", "cursorpos"], capture_output=True, text=True).stdout.split(",")
    pos = [float(at[0]), float(at[1])] if len(at) == 2 else [width / 2, height / 2]
    now = lambda: int(time.monotonic() * 1000) & 0xFFFFFFFF
    frame = lambda: wl.send(ptr, 4)

    def move(x, y):
        pos[0], pos[1] = x, y
        wl.send(ptr, 1, struct.pack("<IIIII", now(), round(x), round(y), width, height))  # motion_absolute
        frame()

    def button(b, down):
        wl.send(ptr, 2, struct.pack("<III", now(), BTN[b], 1 if down else 0))
        frame()

    for cmd in filter(None, (c.strip() for c in script.split(";"))):
        op, *args = cmd.split()
        if op == "move":
            x, y = float(args[0]), float(args[1])
            steps = int(args[2]) if len(args) > 2 else 1
            x0, y0 = pos
            for i in range(1, steps + 1):
                move(x0 + (x - x0) * i / steps, y0 + (y - y0) * i / steps)
                if steps > 1:
                    time.sleep(0.016)
        elif op in ("down", "up"):
            button(args[0] if args else "left", op == "down")
        elif op == "click":
            b = args[0] if args else "left"
            button(b, True)
            time.sleep(0.05)
            button(b, False)
        elif op == "scroll":
            wl.send(ptr, 3, struct.pack("<IIi", now(), 0, int(float(args[0]) * 256)))  # axis (wl_fixed)
            frame()
        elif op == "sleep":
            time.sleep(int(args[0]) / 1000)
        else:
            raise SystemExit(f"vpointer: unknown command {op!r}")
        wl.roundtrip()
    wl.send(ptr, 8)  # destroy
    wl.roundtrip()


if __name__ == "__main__":
    main()
