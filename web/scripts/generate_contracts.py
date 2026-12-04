"""Dependency-free schema snapshot generator; never edits backend contracts."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "web/src/lib/contracts.ts"


def convert(schema: dict) -> str:
    if "$ref" in schema:
        return schema["$ref"].rsplit("/", 1)[1]
    if "const" in schema:
        return json.dumps(schema["const"])
    if "enum" in schema:
        return " | ".join(json.dumps(v) for v in schema["enum"])
    if "anyOf" in schema:
        return " | ".join(convert(s) for s in schema["anyOf"])
    kind = schema.get("type")
    if kind == "array":
        return f"Array<{convert(schema.get('items', {}))}>"
    if kind == "object" or "properties" in schema:
        props = schema.get("properties", {})
        required = schema.get("required", [])
        if not props:
            extra = schema.get("additionalProperties", {})
            return f"Record<string, {convert(extra) if isinstance(extra, dict) else 'unknown'}>"
        return "{\n" + "\n".join(
            f"  {json.dumps(k)}{'' if k in required else '?'}: {convert(v)};"
            for k, v in props.items()
        ) + "\n}"
    return {"string": "string", "integer": "number", "number": "number", "boolean": "boolean", "null": "null"}.get(kind, "unknown")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = json.loads((ROOT / "api/openapi.json").read_text(encoding="utf-8"))
    output = "// Generated from api/openapi.json. Run npm run contracts. Do not edit.\n"
    output += "\n\n".join(f"export type {k} = {convert(v)};" for k, v in data["components"]["schemas"].items()) + "\n"
    if args.check:
        if not TARGET.exists() or TARGET.read_text(encoding="utf-8") != output:
            raise SystemExit("Web contract snapshot differs from api/openapi.json")
        print("Web schemas match backend OpenAPI")
    else:
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        TARGET.write_text(output, encoding="utf-8")
        print(f"Generated {len(data['components']['schemas'])} schema types")


if __name__ == "__main__":
    main()
