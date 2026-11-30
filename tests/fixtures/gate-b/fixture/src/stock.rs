//! The stock of a shop: a count of units for each item, keyed by its SKU.

use std::collections::BTreeMap;

/// The units on the shelf for each SKU, kept in SKU order.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Stock {
    units: BTreeMap<String, u32>,
}

impl Stock {
    pub fn new() -> Self {
        Self::default()
    }

    /// Puts units of a SKU on the shelf. The count stops at `u32::MAX`.
    pub fn add(&mut self, sku: &str, units: u32) {
        let count = self.units.entry(sku.to_string()).or_insert(0);
        *count = count.saturating_add(units);
    }

    /// The units of a SKU on the shelf; 0 for a SKU that was never added.
    pub fn units(&self, sku: &str) -> u32 {
        self.units.get(sku).copied().unwrap_or(0)
    }

    /// The units of every SKU together.
    pub fn total(&self) -> u64 {
        self.units.values().map(|&units| u64::from(units)).sum()
    }

    /// The SKUs on the shelf, in SKU order.
    pub fn skus(&self) -> impl Iterator<Item = &str> {
        self.units.keys().map(String::as_str)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn add_twice_sums_the_units_of_one_sku() {
        let mut stock = Stock::new();
        stock.add("BOLT-7", 3);
        stock.add("BOLT-7", 4);
        assert_eq!(stock.units("BOLT-7"), 7);
        assert_eq!(stock.total(), 7);
    }

    #[test]
    fn a_sku_never_added_has_no_units() {
        assert_eq!(Stock::new().units("NUT-1"), 0);
    }

    #[test]
    fn skus_come_in_sku_order() {
        let mut stock = Stock::new();
        stock.add("NUT-1", 1);
        stock.add("BOLT-7", 1);
        assert_eq!(stock.skus().collect::<Vec<_>>(), ["BOLT-7", "NUT-1"]);
    }
}
