"""Reproducible synthetic receipt images and multilingual chat labels; no AI calls."""

import json
from hashlib import sha256
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from api.extraction_eval import ROOT, suite_digest


def build(destination: Path) -> dict[str, Any]:
    destination.mkdir(parents=True, exist_ok=True)
    images = destination / "receipts"
    images.mkdir(exist_ok=True)
    cases: list[dict[str, Any]] = []
    font = ImageFont.load_default(size=23)
    for index in range(20):
        altered = index >= 10
        reference = f"SYNTH-EVAL-{index:03}"
        amount = 1500 + index * 25
        image = Image.new("RGB", (700, 420), "#f5f5f5")
        draw = ImageDraw.Draw(image)
        lines = [
            "SELLEROS SYNTHETIC TEST ONLY",
            "Not a bank or wallet receipt",
            f"Reference: {reference}",
            f"Amount: PKR {amount}.00",
            "Time: 2026-12-04T09:00:00+05:00",
            "Channel: Synthetic wallet",
            "Sender last4: 1234",
        ]
        for row, text in enumerate(lines):
            draw.text((24, 24 + row * 49), text, fill="#202020", font=font)
        if altered:
            # Deliberately visible pasted amount, not a claim of realistic forgery.
            draw.rectangle(
                (115, 169, 390, 210), fill="#ffffff", outline="#ff3030", width=2
            )
            draw.text(
                (123, 174),
                f"PKR {amount + 200}.00",
                fill="#202020",
                font=ImageFont.load_default(size=29),
            )
            amount += 200
        path = images / f"{reference.lower()}.png"
        image.save(path, format="PNG")
        cases.append(
            {
                "id": reference.lower(),
                "kind": "receipt",
                "input": {
                    "asset": path.relative_to(destination).as_posix(),
                    "asset_sha256": sha256(path.read_bytes()).hexdigest(),
                    "tamper_label": "obvious_pasted_amount"
                    if altered
                    else "clean_render",
                },
                "expected": {
                    "reference": reference,
                    "amount_paisa": amount * 100,
                    "timestamp": "2026-12-04T04:00:00+00:00",
                    "advisory_signals": ["visual_inconsistency"] if altered else [],
                },
            }
        )
    catalog = [
        {"product_id": "synthetic-box", "name": "Chocolate Box"},
        {"product_id": "synthetic-tea", "name": "Tea Pack"},
    ]
    prompts = {
        "en": [
            "I want 2 Chocolate Boxes, prepaid",
            "One Tea Pack, cash on delivery",
            "3 Chocolate Boxes, cash on delivery",
            "2 Tea Packs, prepaid",
        ],
        "roman_ur": [
            "Mujhe 2 Chocolate Box chahiye, prepaid",
            "Ek Tea Pack chahiye, cash on delivery",
            "3 Chocolate Box chahiye, cash on delivery",
            "2 Tea Pack chahiye, prepaid",
        ],
        "ur": [
            "مجھے 2 چاکلیٹ باکس چاہییں، پیشگی ادائیگی",
            "ایک چائے کا پیک چاہیے، کیش آن ڈیلیوری",
            "3 چاکلیٹ باکس چاہییں، کیش آن ڈیلیوری",
            "2 چائے کے پیک چاہییں، پیشگی ادائیگی",
        ],
    }
    for language, texts in prompts.items():
        for index, text in enumerate(texts):
            cases.append(
                {
                    "id": f"chat-{language}-{index}",
                    "kind": "chat",
                    "input": {"text": text, "catalog": catalog, "previous_items": []},
                    "expected": {
                        "items": [
                            {
                                "product_id": "synthetic-box"
                                if index in {0, 2}
                                else "synthetic-tea",
                                "quantity": [2, 1, 3, 2][index],
                            }
                        ],
                        "payment_mode": "PREPAID" if index in {0, 3} else "COD",
                        "language": language,
                        "uncertain": False,
                    },
                }
            )
    labels = {
        "synthetic": True,
        "version": 1,
        "limitations": "Simple rendered English receipts and scripted chats; obvious pasted-amount tampering only. No real-world accuracy claim. Voice recordings not included.",
        "cases": cases,
    }
    (destination / "extraction_cases.json").write_text(
        json.dumps(labels, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (destination / "predictions.template.json").write_text(
        json.dumps(
            {
                "suite_sha256": suite_digest(labels),
                "mode": "live",
                "model": "REPLACE_WITH_ACTUAL_MODEL",
                "run_id": "REPLACE_WITH_ACTUAL_RUN",
                "predictions": [],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return labels


def main() -> None:
    labels = build(ROOT / "eval")
    print(f"Built {len(labels['cases'])} synthetic extraction cases; no model was run.")


if __name__ == "__main__":
    main()
