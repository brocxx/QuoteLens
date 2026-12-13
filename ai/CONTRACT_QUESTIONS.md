# Contract questions from the AI layer

The contract was followed as written in every case below; these are for the team lead to settle.

1. **Quintal vs tonne (prompt text, not the contract).** The AI brief says to map "quintal" to `tonne`,
   but the contract `Unit` includes `"quintal"` and 1 quintal = 100 kg. We return `"quintal"` and never
   convert. The engine already converts it (`engine/quotelens_engine/units.py`: quintal = 100 kg), so
   the only change needed is to the wording of the AI brief.
2. **`needs_review` for unstated optional fields.** Rule E1 says unstated -> `needs_review: true`; the
   frozen `extract.response.json` has `false` for unstated spec / GST / payment days. We follow the
   fixture (see ASSUMPTIONS.md #6). The web verification gate should treat these as optional.
3. **`overall_confidence` in the fixture is 0.9**, but rule E5 (min of price and unit confidence) gives
   0.95 for the same quotes. We follow E5.
4. **Extra key in `draft.response.json`.** The fixture has `"_alt_kn"`, which is not in `DraftResponse`
   and is rejected by `extra="forbid"`. Our responses never include it.
5. **Rival supplier names for the draft guardrail.** `DraftRequest` carries no list of other suppliers.
   We read the rival from `clarification.flip_note`. An optional `other_supplier_names: string[]` field
   would make this check exact.
6. **Price ranges in extraction.** `Field<number>` cannot hold a stated range ("58-60/kg"). We return
   `null` + review + a warning, and the owner enters the range in the verification gate.
