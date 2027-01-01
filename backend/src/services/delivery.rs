use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DeliveryZoneId {
    InsideDhaka,
    DhakaSuburb,
    OutsideDhaka,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WeightSlab {
    pub max_kg: f64,
    pub customer_charge: i64,
    pub courier_cost: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DeliveryQuote {
    pub zone: DeliveryZoneId,
    pub billable_weight_kg: f64,
    pub customer_charge: i64,
    pub courier_cost: i64,
    pub cod_fee: i64,
    pub net_margin: i64,
    pub is_free: bool,
    pub is_partial_free: bool,
}

/// Exact server-side mirror of /user and /admin delivery.ts
/// - Margin-safe slabs (every slab >= Steadfast cost)
/// - Free delivery threshold >= 3,000 BDT capped at 5 kg (excess charged extra/kg rate)
pub fn calculate_delivery_quote(
    zone: DeliveryZoneId,
    raw_weight_kg: f64,
    order_subtotal: i64,
    packaging_weight_kg: f64,
    free_threshold_bdt: i64,
    free_max_weight_kg: f64,
    cod_fee_pct: f64,
) -> DeliveryQuote {
    let slabs: &[WeightSlab] = match zone {
        DeliveryZoneId::InsideDhaka => &[
            WeightSlab { max_kg: 0.5, customer_charge: 70, courier_cost: 65 },
            WeightSlab { max_kg: 1.0, customer_charge: 85, courier_cost: 75 },
            WeightSlab { max_kg: 2.0, customer_charge: 105, courier_cost: 95 },
            WeightSlab { max_kg: 3.0, customer_charge: 125, courier_cost: 115 },
            WeightSlab { max_kg: 5.0, customer_charge: 170, courier_cost: 155 },
        ],
        DeliveryZoneId::DhakaSuburb => &[
            WeightSlab { max_kg: 0.5, customer_charge: 115, courier_cost: 105 },
            WeightSlab { max_kg: 1.0, customer_charge: 115, courier_cost: 105 },
            WeightSlab { max_kg: 2.0, customer_charge: 135, courier_cost: 125 },
            WeightSlab { max_kg: 3.0, customer_charge: 155, courier_cost: 145 },
            WeightSlab { max_kg: 5.0, customer_charge: 200, courier_cost: 185 },
        ],
        DeliveryZoneId::OutsideDhaka => &[
            WeightSlab { max_kg: 0.5, customer_charge: 125, courier_cost: 115 },
            WeightSlab { max_kg: 1.0, customer_charge: 145, courier_cost: 135 },
            WeightSlab { max_kg: 2.0, customer_charge: 165, courier_cost: 155 },
            WeightSlab { max_kg: 3.0, customer_charge: 185, courier_cost: 175 },
            WeightSlab { max_kg: 5.0, customer_charge: 230, courier_cost: 215 },
        ],
    };

    let extra_per_kg_customer: i64 = 25;
    let extra_per_kg_courier: i64 = 20;

    let total_weight = ((raw_weight_kg + packaging_weight_kg) * 100.0).round() / 100.0;
    let billable = total_weight.max(0.1);

    let (cust, cost) = if let Some(s) = slabs.iter().find(|s| billable <= s.max_kg) {
        (s.customer_charge, s.courier_cost)
    } else {
        let last = slabs.last().unwrap();
        let extra = (billable - last.max_kg).ceil() as i64;
        (
            last.customer_charge + extra * extra_per_kg_customer,
            last.courier_cost + extra * extra_per_kg_courier,
        )
    };

    let meets_free = free_threshold_bdt > 0 && order_subtotal >= free_threshold_bdt;
    let (final_charge, is_free, is_partial_free) = if meets_free {
        if billable <= free_max_weight_kg {
            (0, true, false)
        } else {
            let excess_kg = (billable - free_max_weight_kg).ceil() as i64;
            (excess_kg * extra_per_kg_customer, false, true)
        }
    } else {
        (cust, false, false)
    };

    let cod_fee = ((order_subtotal as f64) * cod_fee_pct / 100.0).round() as i64;
    let net_margin = final_charge - cost - cod_fee;

    DeliveryQuote {
        zone,
        billable_weight_kg: billable,
        customer_charge: final_charge,
        courier_cost: cost,
        cod_fee,
        net_margin,
        is_free,
        is_partial_free,
    }
}

/// Exact server-side mirror of /user delivery.ts estimateVariantWeightKg.
/// Used as default when a variant's weight_kg is missing or <= 0.
pub fn estimate_variant_weight_kg(size: &str) -> f64 {
    let s = size.trim().to_lowercase();
    let num_str: String = s
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let Ok(num) = num_str.parse::<f64>() else {
        return 0.5;
    };
    if num <= 0.0 || num.is_nan() {
        return 0.5;
    }
    let val = if s.contains("ml") {
        (num / 1000.0) * 0.92
    } else if s.contains('l') {
        num * 0.92
    } else if s.contains("kg") {
        num
    } else if s.contains('g') {
        num / 1000.0
    } else {
        0.5
    };
    (val * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inside_dhaka_1l_oil_covers_cost() {
        let q = calculate_delivery_quote(DeliveryZoneId::InsideDhaka, 0.92, 300, 0.1, 3000, 5.0, 1.0);
        assert_eq!(q.billable_weight_kg, 1.02);
        assert_eq!(q.customer_charge, 105);
        assert_eq!(q.courier_cost, 95);
        assert!(q.customer_charge > q.courier_cost);
    }

    #[test]
    fn inside_dhaka_500ml_oil_matches_client() {
        let w = estimate_variant_weight_kg("500ml");
        assert_eq!(w, 0.46);
        let q = calculate_delivery_quote(DeliveryZoneId::InsideDhaka, w, 150, 0.1, 3000, 5.0, 1.0);
        assert_eq!(q.billable_weight_kg, 0.56);
        assert_eq!(q.customer_charge, 85);
    }

    #[test]
    fn outside_10kg_dates_applies_5kg_free_cap() {
        let q = calculate_delivery_quote(DeliveryZoneId::OutsideDhaka, 10.0, 9000, 0.1, 3000, 5.0, 1.0);
        assert!(q.is_partial_free);
        assert_eq!(q.customer_charge, 6 * 25); // ceil(10.1 - 5.0) = 6 extra kg
    }
}
