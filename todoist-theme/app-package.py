"""Print Todoist's package.json (read from the .asar in argv[1]) with loader.js as its entry point."""
import json
import struct
import sys

with open(sys.argv[1], "rb") as f:
    _, header_size, _, json_size = struct.unpack("<4I", f.read(16))
    files = json.loads(f.read(json_size))["files"]

    def read(path):
        node = {"files": files}
        for part in path.split("/"):
            node = node["files"][part]
        f.seek(8 + header_size + int(node["offset"]))
        return f.read(node["size"])

    package = json.loads(read("package.json"))
    read(package["main"].removeprefix("./"))  # fails here if the entry point moved
package["main"] = "loader.js"
print(json.dumps(package, indent=2))
