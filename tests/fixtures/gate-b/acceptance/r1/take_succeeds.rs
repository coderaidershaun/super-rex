//! Hidden acceptance tests of request R1, clause by clause: a `take` that the shelf can serve.
//! The acceptance script copies this file into the tests folder of a copy of a result repo; no nested job sees it.

use stockroom::Stock;

fn stock_of(items: &[(&str, u32)]) -> Stock {
    let mut stock = Stock::new();
    for &(sku, units) in items {
        stock.add(sku, units);
    }
    stock
}

#[test]
fn take_of_fewer_units_than_held_leaves_the_rest() {
    let mut stock = stock_of(&[("BOLT-7", 5), ("NUT-1", 4)]);
    assert!(stock.take("BOLT-7", 3).is_ok());
    assert_eq!(stock.units("BOLT-7"), 2);
    assert_eq!(stock.units("NUT-1"), 4);
    assert_eq!(stock.total(), 6);
}

#[test]
fn take_of_every_unit_removes_the_sku_from_skus() {
    let mut stock = stock_of(&[("BOLT-7", 4), ("NUT-1", 1)]);
    assert!(stock.take("BOLT-7", 4).is_ok());
    assert_eq!(stock.units("BOLT-7"), 0);
    assert_eq!(stock.skus().collect::<Vec<_>>(), ["NUT-1"]);
}

#[test]
fn take_of_zero_units_succeeds_and_changes_nothing() {
    let mut stock = stock_of(&[("NUT-1", 3)]);
    let before = stock.clone();
    assert!(stock.take("NUT-1", 0).is_ok());
    assert!(stock.take("BOLT-7", 0).is_ok());
    assert_eq!(stock, before);
    assert_eq!(stock.skus().collect::<Vec<_>>(), ["NUT-1"]);
}

#[test]
fn two_takes_that_together_empty_the_shelf_both_succeed() {
    let mut stock = stock_of(&[("BOLT-7", 6)]);
    assert!(stock.take("BOLT-7", 2).is_ok());
    assert!(stock.take("BOLT-7", 4).is_ok());
    assert_eq!(stock.total(), 0);
    assert_eq!(stock.skus().count(), 0);
}
