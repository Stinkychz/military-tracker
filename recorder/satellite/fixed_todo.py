"""Prints the watched areas that have no usable list of fixed things in a folder. Used by satellite-fixed.yml."""
import json, pathlib, sys

METHOD = 1  # raise when radar.py or fixed.py changes what is found, so every area is read again


def todo(seas, folder):
    def current(a):
        f = folder / f'{a["id"]}.json'
        old = json.loads(f.read_text()) if f.exists() else {}
        return old.get("box") == a["box"] and old.get("v") == METHOD
    return [a["id"] for a in seas if not current(a)]


if __name__ == "__main__":
    seas = json.loads((pathlib.Path(__file__).parent / "watch.json").read_text())["seas"]
    print(json.dumps(todo(seas, pathlib.Path(sys.argv[1]))))
