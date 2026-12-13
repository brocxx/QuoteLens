# QuoteLens Decision Engine — Formulas (2-Minute Reference)

All arithmetic uses `decimal.Decimal` (precision 28) and rounds half-up to 4 decimal places only when serialising to JSON. Unbounded (`null`) inputs required by the chosen `basis` are **never guessed** — the quote is excluded and listed in `unbounded_unknowns`.

## 1. Unit Normalisation (per kg)
- **Weight prices:** `g` $\to \times 1000$, `kg` $\to \times 1$, `quintal` $\to / 100$, `tonne` $\to / 1000$.
- **Piece / metre:** converted via `price / kg_per_unit` when `kg_per_unit` is given; if all quotes share the same non-weight unit without `kg_per_unit`, they are compared per that unit with a warning.
- **Freight:** `per_kg` $\to \times 1$, `per_tonne` $\to / 1000$, `per_order` $\to / \text{order\_qty\_kg}$.

## 2. Indian Landed Cost (`lo` and `hi` scenarios)
For each quote:
$$\text{base} = \text{price} + \text{freight}$$
$$\text{cash\_outflow} = \text{base} \times \left(1 + \frac{g}{100}\right)$$
$$\text{net\_cost} = \begin{cases} \text{base} & \text{if ITC eligible} \\ \text{base} \times \left(1 + \frac{g}{100}\right) & \text{otherwise} \end{cases}$$
$$\text{financing\_adjusted} = \frac{\text{net\_cost}}{1 + \left(\frac{r}{100}\right) \cdot \left(\frac{d}{365}\right)}$$

Because cost increases in $(\text{price}, \text{freight}, g)$ and decreases in payment days $d$:
- `at_lo` uses $(\text{price}_{\text{lo}}, \text{freight}_{\text{lo}}, g_{\text{lo}}, d_{\text{hi}})$
- `at_hi` uses $(\text{price}_{\text{hi}}, \text{freight}_{\text{hi}}, g_{\text{hi}}, d_{\text{lo}})$

## 3. Dominance & Minimax Regret
- **Dominance:** Quote $i$ is dominated by $j$ if $\text{cost}_i.\text{lo} > \text{cost}_j.\text{hi}$ (strict).
- **Max regret** (over all bounded comparable quotes):
  $$\text{max\_regret}_i = \max\left(0,\; \text{cost}_i.\text{hi} - \min_{j \neq i} \text{cost}_j.\text{lo}\right)$$
- **Interim pick:** The `candidate` (non-dominated) quote with minimum $\text{max\_regret}_i$. Candidates within `tie_epsilon` tie and are surfaced in `ties` (ordered by lower `cost.hi`, then `quote_id`).

## 4. Clarification Ranking & Flip Threshold
For each uncertain interval $[lo, hi]$ on a candidate quote:
1. Fix the field to $lo$ and to $hi$; re-run dominance and regret to obtain $\text{minimax}(lo)$ and $\text{minimax}(hi)$.
2. $\text{residual\_regret\_if\_resolved} = \max(\text{minimax}(lo), \text{minimax}(hi))$.
3. $\text{regret\_reduction} = \max(0, \text{pick.max\_regret} - \text{residual})$.
4. Rank unknowns by residual regret ascending (tie-break: wider interval, `quote_id`, field order).
5. **Flip threshold:** 80-iteration `Decimal` bisection on $[lo, hi]$ solving $\text{cost}_Q(x) = \text{cost}_{\text{rival}}$ (`null` if outside $[lo, hi]$).

## 5. Sensitivity
Widen every non-exact interval ($hi > lo$) by `sensitivity_widen_pct`% of its own width on each side (clamping at $\ge 0$, and GST to $[0, 100]$). Exact values are never widened. If the pick changes, `fragile = true`.
