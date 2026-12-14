# Recommendation Table Column Guide

This guide explains the columns used in the main recommendation table and in the **By City**, **By Season**, and **By Festival** suggestion tables.

Read a row from left to right: identify the item, understand its demand, compare current stock with the target, and then use the priority score and action to decide what to do.

## 1. Product / SKU

Identifies the inventory item.

- **Product** is the customer-facing product name.
- **SKU** is the unique product or stock identifier.
- The smaller supporting text may include size, color, and category.

Use this column to confirm that the recommendation refers to the correct product variant.

## 2. Profile

Describes the fashion group used by the recommendation engine, such as outerwear, lightweight clothing, or all-season fashion.

The current overall recommendation path may display `general`. This is a valid fallback when no more specific profile is applied.

## 3. Demand

Summarizes average sales speed during the selected sales-history period.

```text
Average daily demand = units sold / sales-history days
```

The current thresholds are:

- **High:** more than 5 units per day
- **Medium:** more than 1 and up to 5 units per day
- **Low:** 1 unit per day or less

Demand is a quick label; use **Sold**, **Forecast**, and **Trend** for more context.

## 4. Forecast

Estimates how many units customers may need during the selected stock-coverage period. The engine starts with average daily demand, adjusts it for recent demand growth, and multiplies it by the requested coverage days.

```text
Adjusted daily demand = average daily demand × (1 + demand growth %)
Forecast = adjusted daily demand × stock-coverage days
```

The displayed result is rounded to a whole unit.

## 5. Sold

Shows the actual number of units sold during the selected sales-history period. For example, with a 30-day filter, **Sold** represents sales recorded in those 30 days.

This is historical performance, while **Forecast** estimates future need.

## 6. Current Stock

Shows the units currently available in inventory. It comes from the current inventory record or the latest stock movement available for the product.

Compare this value with **Target Stock**:

- Current stock below target usually means a refill is needed.
- Current stock near target usually means inventory is adequate.
- Current stock far above target may indicate excess stock.

## 7. Stock Coverage

Estimates how many days the current stock will last at the forecast daily demand rate.

```text
Stock coverage days = current stock / forecast daily demand
```

Coverage status is measured against the selected stock-coverage period:

- **Critical:** up to 20% of the requested period
- **Low:** above 20% and up to 50%
- **Healthy:** above 50% and up to 150%
- **Excess:** above 150%

If forecast daily demand is zero, the engine treats coverage as effectively unlimited.

## 8. Trend

Shows external product-interest strength on a 0–100 scale. Higher scores indicate stronger current interest.

- **80–100:** Strongly Trending
- **60–79:** Trending
- **40–59:** Stable
- **20–39:** Declining
- **0–19:** Strongly Declining

Trend complements sales data. A product can have low recent sales but a rising trend, which may still justify keeping stock available.

## 9. Target Stock

Shows the recommended stock level for the requested coverage period. It includes a 15% safety-stock buffer and is rounded up.

```text
Safety stock = forecast × 15%
Target stock = round up(forecast + safety stock)
```

The safety buffer helps absorb small demand changes or restocking delays.

## 10. Refill Now

Shows how many units should be added now to reach the target.

```text
Refill now = max(0, target stock − current stock)
```

A value of `0` means the product already has enough stock for the calculated target.

## 11. Priority Score

Ranks restocking urgency from 0–100. Higher values should generally be reviewed first.

The score combines:

| Factor | Weight |
|---|---:|
| Stockout risk | 30% |
| Forecast demand | 20% |
| Trend score | 20% |
| Demand growth | 15% |
| Sales velocity | 10% |
| Profit contribution | 5% |

Priority is a decision aid, not an automatic purchase order. Confirm supplier lead time, available budget, and product margin before ordering.

## 12. Action

Translates the calculation into a clear next step.

- **Refill more:** high stockout risk and strong trend
- **Refill normally:** meaningful stockout risk
- **Refill a little:** a small quantity is needed to reach target
- **Do not refill / pause refill:** weak trend, very low sales, and excess stock
- **Stock sufficient:** current inventory already covers the target

## Worked example

Assume a product has:

- 60 units sold in the last 30 days
- 40 units sold in the previous 30 days
- 20 units currently in stock
- A 14-day stock-coverage target
- A trend score of 70

The simplified calculation is:

1. Average daily demand: `60 / 30 = 2` units per day.
2. Demand growth: `(60 − 40) / 40 = 50%`.
3. Adjusted daily demand: `2 × 1.50 = 3` units per day.
4. Forecast: `3 × 14 = 42` units.
5. Safety stock: `42 × 15% = 6.3` units.
6. Target stock: round up `42 + 6.3`, giving `49` units.
7. Refill now: `49 − 20 = 29` units.
8. Stock coverage: `20 / 3 = 6.7` days, which is **Low** for a 14-day target.
9. Trend 70 is **Trending**, increasing the product's refill priority.

The final **Priority Score** also includes normalized forecast, growth, sales velocity, and profit inputs, so it should be taken from the application rather than calculated from this simplified example alone.

## Focused suggestion views

The **By City**, **By Season**, and **By Festival** dialogs use the same columns and row layout as the main table. They include every product that needs refilling through paginated results and enforce at least:

- 90 days of sales history
- A 30-day stock-coverage target

This longer window reduces short-term noise when presenting focused suggestions.

Context affects the calculation as follows:

- **City:** Uses sales recorded in the selected city and prefers trend data for that city or mapped region. National trend is used only as a fallback.
- **Season:** Blends measured historical seasonal affinity with the garment's weather suitability using a conservative geometric mean.
- **Festival:** Applies the festival's season plus a product-profile suitability factor for that event.

The number of displayed rows per page can be changed to 10, 20, or 50. This controls presentation only; it does not limit or change the ranked result set.
