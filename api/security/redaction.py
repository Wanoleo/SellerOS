"""Deterministic minimization for textual model inputs; not a general PII detector."""

import re
import unicodedata

# Pakistan IBANs contain 24 alphanumeric characters. Consume the exact account
# length so a following report word/date/amount is not swallowed by redaction.
PAKISTAN_IBAN = re.compile(
    r"\bPK[0-9]{2}(?:[\s-]{0,4}[A-Z0-9]){20}(?![A-Z0-9])", re.IGNORECASE
)
COMPACT_IBAN = re.compile(r"\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b", re.IGNORECASE)


def redact_private_text(text: str) -> str:
    """Mask supported IBAN, long-number and email forms, including decimal scripts.

    Callers preserve only the dates/references their task needs before this
    helper runs. Classification prompts do not need raw financial identifiers.
    """
    text = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text)
    text = PAKISTAN_IBAN.sub("[account redacted]", text)
    text = COMPACT_IBAN.sub("[account redacted]", text)
    text = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[email redacted]", text)
    return re.sub(r"(?<!\w)\+?(?:\d[\s().-]*){7,}\d(?!\w)", "[number redacted]", text)


def redact_report_question(text: str) -> str:
    """Keep explicit report dates while minimizing other textual identifiers."""
    text = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text)
    # Mask whole accounts first, including any date-like substrings within them.
    text = PAKISTAN_IBAN.sub("[account redacted]", text)
    text = COMPACT_IBAN.sub("[account redacted]", text)
    # Splitting avoids placeholder collisions with arbitrary user-authored text.
    parts = re.split(r"(\b\d{4}-\d{2}-\d{2}\b)", text)
    return "".join(
        part if index % 2 else redact_private_text(part)
        for index, part in enumerate(parts)
    )
