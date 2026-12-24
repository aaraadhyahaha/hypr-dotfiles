# dock-lab

A nested Hyprland on a headless output with its own runtime, state, data dirs and D-Bus. It runs the
shell and the `hypr/` look, animation and layer-rule files of the checkout these scripts are in.
Nothing appears on the user's screen. `start.sh --visible` opens it as a window: only with the user's OK.

```sh
scripts/dock-lab/start.sh            # or: start.sh 1.5   (fractional scale)
scripts/dock-lab/shell.sh            # (re)start the shell in the lab after code changes
( . scripts/dock-lab/env.sh; hyprctl dispatch 'hl.dsp.exec_cmd("kitty")' )
python3 -I scripts/dock-lab/vpointer.py 1920 1080 'move 960 1050 20; sleep 300; click'
( . scripts/dock-lab/env.sh; ags request launcher-bench fire settings '12*37' /notes )   # launcher timings (ms)
scripts/dock-lab/stop.sh             # always, when done
```

- `env.sh` changes the shell's environment: source it inside `( ... )` in one command.
- Each `vpointer.py` call is one device: a drag must be one call (`move ...; down; move ... 20; up`).
- Launch only harmless apps (kitty, Files, Calculator): `HOME` is shared, so a browser or mail app
  would open the real profile.
- dconf is a throwaway copy (`~/.config/dconf/dllab`, removed by `stop.sh`): DND and settings
  written in the lab never reach the real ones.
- System services are shared (network, Bluetooth, power). `guard/` stops the shell's own commands (rfkill, systemctl,
  loginctl, brightnessctl, powerprofilesctl, hypridle…): they are written to `$DOCKLAB_DIR/guard.log` and not run.
  It can't stop what goes over D-Bus: Wi-Fi and Bluetooth switches and connections, the charge limit. Never click those,
  and never send input while Settings or the Control Center is open: a lab run once pressed the real Airplane Mode switch.
  PipeWire is not reachable.
- `ags.log` in `$DOCKLAB_DIR` has the shell's errors. AT-SPI, awww and empty-keyring warnings are expected.
- Stop things by recorded PID; `pkill -f` matches your own command line.
- `ags quit` without the lab env kills the real shell. Use `shell.sh stop`.
