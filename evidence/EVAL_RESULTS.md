# Synthetic backend evaluation

Scope: deterministic rules and allocation ledger using memory storage. This does not measure Gemini extraction, real-world fraud, HTTP load, device behavior or dispatch approval safety.

| Metric | Observed value |
|---|---:|
| Cases passing | 60 / 60 |
| Incorrect verifications | 0 |
| Incorrect verification rate per case | 0.0 |
| duplicate_true_positive | 20 |
| duplicate_false_positive | 0 |
| duplicate_false_negative | 0 |
| duplicate_true_negative | 40 |
| duplicate_precision | 1.0 |
| duplicate_recall | 1.0 |
| reconciliation_accuracy | 1.0 |
| Mean backend reconciliation seconds | 0.004758675000630319 |

Duplicate detection is counted from observed R4/R8 findings, not inferred from all conflict statuses. Six families contain ten synthetic cases each. Undefined ratios are null. Full cases: BACKEND_EVAL_RESULTS.json.

Actual receipt/chat/voice/address/price extraction and tamper accuracy remain unmeasured; see AI_EXTRACTION_RESULTS.json. No pilot or real-model performance is claimed.
